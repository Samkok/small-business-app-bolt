import React, { useState } from 'react';
import { Alert } from 'react-native';
import { useTranslation } from 'react-i18next';
import ProductForm from '@/src/components/products/ProductForm';
import ImportStockForm from '@/src/components/inventory/ImportStockForm';
import OpeningStockForm, { StockSource, StockSourceSwitch } from '@/src/components/inventory/OpeningStockForm';

export interface ProductFlowResult {
  product: any;
  /** A new product was added (false when an existing one was edited). */
  created: boolean;
  /** An import was saved (received now or on the way), so stock and import lists changed. */
  stockAdded: boolean;
}

interface AddProductFlowProps {
  /** Edit this product; without it a new product is added step by step. */
  product?: any;
  /** Finished: the host closes its sheet and refreshes. */
  onDone: (result: ProductFlowResult) => void;
  /** Closed before anything was saved. */
  onCancel: () => void;
}

/**
 * Adding a product, inside one sheet:
 *   Steps 1-3  the product (ProductForm's wizard: what it is, how it is sold, its price),
 *   Step 4     its stock, one of:
 *           a new purchase (an import: received now, or on the way),
 *           stock already in the shop (opening stock: a quantity and what one cost),
 *           or skipped for later.
 * Editing shows the product form alone; its "Bought more?" link opens an import the same way.
 */
export default function AddProductFlow({ product, onDone, onCancel }: AddProductFlowProps) {
  const { t } = useTranslation();
  // Set once the product is saved (first stock) or "Bought more?" is tapped (restock)
  const [stockFor, setStockFor] = useState<{ product: any; first: boolean } | null>(null);
  // Step 2: a new purchase (import) or stock already on the shelf
  const [source, setSource] = useState<StockSource>('purchase');

  if (stockFor) {
    const skip = () => {
      Alert.alert(
        t('productFlow.skippedTitle'),
        t('productFlow.skippedMessage', { name: stockFor.product.name }),
      );
      onDone({ product: stockFor.product, created: true, stockAdded: false });
    };
    const done = () => onDone({ product: stockFor.product, created: stockFor.first, stockAdded: true });
    const sourceSwitch = stockFor.first ? <StockSourceSwitch value={source} onChange={setSource} /> : null;
    if (stockFor.first && source === 'have') {
      return <OpeningStockForm product={stockFor.product} topSlot={sourceSwitch} onComplete={done} onSkip={skip} />;
    }
    return (
      <ImportStockForm
        key={stockFor.product.id}
        initialProduct={stockFor.product}
        firstStock={stockFor.first ? { productName: stockFor.product.name } : null}
        topSlot={sourceSwitch}
        onComplete={done}
        onSkip={skip}
        // A restock left without saving goes back to the product
        onCancel={stockFor.first ? skip : () => setStockFor(null)}
      />
    );
  }

  return (
    <ProductForm
      product={product}
      stepped={!product}
      onSave={(saved, info) => {
        if (info?.created && saved?.id) setStockFor({ product: saved, first: true });
        else onDone({ product: saved, created: false, stockAdded: false });
      }}
      onRestock={(p) => setStockFor({ product: p, first: false })}
      onCancel={onCancel}
    />
  );
}
