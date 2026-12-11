import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Modal,
  ActivityIndicator,
} from 'react-native';
import { useTheme } from '@/src/context/ThemeContext';
import { useAuth } from '@/src/context/AuthContext';
import { Card } from '@/src/components/ui/Card';
import Input from '@/src/components/ui/Input';
import { Button } from '@/src/components/ui/Button';
import { ImageUpload } from '@/src/components/ui/ImageUpload';
import { X, Package, DollarSign, FileText, ChartBar as BarChart3, Barcode, ChevronDown, ChevronUp, Layers, Plus, Pencil, RefreshCw, RotateCcw, Truck, ChevronRight } from 'lucide-react-native';
import { productService } from '@/src/services/products';
import { stockAdjustmentService } from '@/src/services/stockAdjustments';
import { productCostService } from '@/src/services/productCost';
import { useTranslation } from '@/src/locales';
import { storageService } from '@/src/services/storage';
import BarcodeScanner from '@/src/components/inventory/BarcodeScanner';
import { useCurrency } from '@/src/hooks/useCurrency';
import { unitService, UnitGroup, Unit } from '@/src/services/units';
import { Currency } from '@/src/services/currencies';
import { CurrencyEditorModal } from '@/src/components/settings/CurrencyEditorModal';
import {
  ChoiceCard,
  EMPTY_PACK_DRAFT,
  MarginHint,
  OptionalLink,
  PackDraft,
  PackDraftEditor,
  SellMode,
  WizardHeader,
  packDraftName,
  packDraftProblem,
  packDraftToUnits,
  unitsSummary,
} from '@/src/components/products/ProductWizardParts';
import { UnitGroupEditorModal } from '@/src/components/inventory/UnitGroupEditorModal';

interface ProductFormProps {
  product?: any;
  onSave: (product: any, info?: { created: boolean }) => void;
  onCancel: () => void;
  /** Adding a product (see AddProductFlow): the form becomes a wizard of three short steps
   * (what, how it is sold, price) with no stock fields, since stock is the flow's last step;
   * saving says nothing and hands the product to onSave. */
  stepped?: boolean;
  /** Editing: "Bought more?" under the stock field opens an import for this product, so a restock
   * is recorded as a purchase with its cost instead of overwriting the count. */
  onRestock?: (product: any) => void;
}

/** Whole numbers only: stock counts. */
const digitsOnly = (value: string) => value.replace(/[^\d]/g, '');
/** Digits and one decimal point: prices and costs. */
const decimalOnly = (value: string) => {
  const cleaned = value.replace(/[^\d.]/g, '');
  const dot = cleaned.indexOf('.');
  return dot === -1 ? cleaned : cleaned.slice(0, dot + 1) + cleaned.slice(dot + 1).replace(/\./g, '');
};

/** "Bought more?" link under the stock field when editing: opens an import for the product. */
function RestockLink({ onPress, isDark, label }: { onPress: () => void; isDark: boolean; label: string }) {
  return (
    <TouchableOpacity
      style={[styles.restockLink, { backgroundColor: isDark ? '#1e3a5f' : '#eff6ff' }]}
      onPress={onPress}
      accessibilityRole="button"
    >
      <Truck size={16} color="#2563eb" />
      <Text style={styles.restockLinkText}>{label}</Text>
      <ChevronRight size={16} color="#2563eb" />
    </TouchableOpacity>
  );
}

export default function ProductForm({ product: productProp, onSave, onCancel, stepped: steppedProp, onRestock }: ProductFormProps) {
  // A product found by scanning its barcode while adding: the form then edits it instead.
  // Reset drops it and starts a new product again.
  const [loadedProduct, setLoadedProduct] = useState<any>(null);
  const product = loadedProduct ?? productProp;
  // A new product opens with only what a first sale needs (name, price, stock); the rest sits
  // under "More details". Editing shows everything.
  const [showDetails, setShowDetails] = useState(false);
  const compact = !product && !showDetails;
  // Step 1 of the add-product flow; a product loaded by its barcode is an edit instead
  const stepped = !!steppedProp && !product;
  // bumped by Reset so the populate effects run again for the original product
  const [resetTick, setResetTick] = useState(0);
  const [name, setName] = useState('');
  const [price, setPrice] = useState('');
  // cost of one base unit, entered when the product is first created (0 when left empty)
  const [cost, setCost] = useState('');
  // Required when an existing product's cost is changed by hand (recorded in the cost ledger)
  const [costReason, setCostReason] = useState('');
  const costValueTyped = Math.max(0, parseFloat(cost) || 0);
  const costChanged = !!product && Math.abs(costValueTyped - (Number(product.cost_per_unit) || 0)) > 0.00005;
  const [description, setDescription] = useState('');
  const [barcode, setBarcode] = useState('');
  const [currentStock, setCurrentStock] = useState('');
  const [minStockLevel, setMinStockLevel] = useState('');
  const [imageFile, setImageFile] = useState<any>(null);
  const [imageUrl, setImageUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [imageLoading, setImageLoading] = useState(false);
  const [showBarcodeScanner, setShowBarcodeScanner] = useState(false);
  // 'product' while generating the product barcode, or the unit id for a variant
  const [generatingFor, setGeneratingFor] = useState<string | null>(null);
  const [barcodeError, setBarcodeError] = useState('');
  const [selectedCurrencyId, setSelectedCurrencyId] = useState<string | undefined>(undefined);
  const [showCurrencyPicker, setShowCurrencyPicker] = useState(false);
  const [selectedUnitGroupId, setSelectedUnitGroupId] = useState<string | undefined>(undefined);
  const [showUnitGroupPicker, setShowUnitGroupPicker] = useState(false);
  const [unitGroups, setUnitGroups] = useState<UnitGroup[]>([]);
  const [units, setUnits] = useState<Unit[]>([]);
  const [unitPrices, setUnitPrices] = useState<Record<string, string>>({});
  const [unitVariantNames, setUnitVariantNames] = useState<Record<string, string>>({});
  const [unitBarcodes, setUnitBarcodes] = useState<Record<string, string>>({});
  const [unitBarcodeErrors, setUnitBarcodeErrors] = useState<Record<string, string>>({});
  const [unitNameErrors, setUnitNameErrors] = useState<Record<string, string>>({});
  // Per-unit stock inputs (in that unit's own quantity)
  const [unitStock, setUnitStock] = useState<Record<string, string>>({});
  const [unitMinStock, setUnitMinStock] = useState<Record<string, string>>({});
  const [scanningUnitId, setScanningUnitId] = useState<string | null>(null);
  const [showCurrencyEditor, setShowCurrencyEditor] = useState(false);
  const [editingCurrency, setEditingCurrency] = useState<Currency | null>(null);
  const [showUnitGroupEditor, setShowUnitGroupEditor] = useState(false);
  // "1 Box = 24 Can" per unit group, for the pickers
  const [groupSummaries, setGroupSummaries] = useState<Record<string, string>>({});
  // Full form: a unit's label and barcode fold away until opened
  const [openUnitExtras, setOpenUnitExtras] = useState<Record<string, boolean>>({});
  // Wizard (adding a product): 1 what, 2 how it is sold, 3 price
  const [wizardStep, setWizardStep] = useState(1);
  const [sellMode, setSellMode] = useState<SellMode>('single');
  // an existing unit group's id, or 'new' for the pack typed in the wizard
  const [packChoice, setPackChoice] = useState<string | null>(null);
  const [packDraft, setPackDraft] = useState<PackDraft>(EMPTY_PACK_DRAFT);
  const [packSaving, setPackSaving] = useState(false);
  // the group created from packDraft, so Back then Next does not create it twice
  const [createdPack, setCreatedPack] = useState<{ signature: string; groupId: string } | null>(null);
  const [showDescription, setShowDescription] = useState(false);
  const [showPackBarcodes, setShowPackBarcodes] = useState(false);

  const { isDark } = useTheme();
  const { currentBusiness, isStaff } = useAuth();
  const { t } = useTranslation();
  const { currencies, defaultCurrency, formatPrice, refreshCurrencies } = useCurrency(currentBusiness?.id);
  const isMultiUnit = Boolean(selectedUnitGroupId) && units.length > 0;

  const reloadUnitGroups = async () => {
    if (!currentBusiness?.id) return;
    try {
      const list = await unitService.getUnitGroups(currentBusiness.id);
      setUnitGroups(list);
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => {
    if (product) {
      setName(product.name || '');
      setPrice(product.price?.toString() || '');
      setCost(product.cost_per_unit != null ? String(Number(product.cost_per_unit)) : '');
      setCostReason('');
      setDescription(product.description || '');
      setBarcode(product.barcode || '');
      setBarcodeError('');
      setCurrentStock(product.current_stock?.toString() || '0');
      setMinStockLevel(product.min_stock_level?.toString() || '0');
      setImageFile(null);
      setImageUrl(product.image_url || '');
      setSelectedCurrencyId(product.currency_id || undefined);
      setSelectedUnitGroupId(product.unit_group_id || undefined);
    }
  }, [product, resetTick]);

  // Load unit groups when business changes
  useEffect(() => {
    if (currentBusiness?.id) {
      unitService.getUnitGroups(currentBusiness.id).then(setUnitGroups).catch(console.error);
    }
  }, [currentBusiness?.id]);

  useEffect(() => {
    let alive = true;
    Promise.all(unitGroups.map(g =>
      unitService.getUnits(g.id)
        .then(list => [g.id, unitsSummary(list)] as const)
        .catch(() => [g.id, ''] as const)
    )).then(entries => { if (alive) setGroupSummaries(Object.fromEntries(entries)); });
    return () => { alive = false; };
  }, [unitGroups]);

  // Load units when selectedUnitGroupId changes
  useEffect(() => {
    if (selectedUnitGroupId) {
      unitService.getUnits(selectedUnitGroupId).then((loaded) => {
        setUnits(loaded);
        // The variant label is the unit name unless the user wrote something else
        setUnitVariantNames(prev => {
          const next = { ...prev };
          loaded.forEach(u => { if (!(next[u.id] || '').trim()) next[u.id] = u.name; });
          return next;
        });
      }).catch(console.error);
    } else {
      setUnits([]);
      setUnitPrices({});
      setUnitVariantNames({});
      setUnitBarcodes({});
      setUnitBarcodeErrors({});
      setUnitNameErrors({});
      setUnitStock({});
      setUnitMinStock({});
    }
  }, [selectedUnitGroupId]);

  // Multi-unit prices: the base unit sells at the product price above, and a pack starts at
  // factor × that price. A pack price the user typed is kept; one that still equals the last
  // suggestion follows the price when it changes.
  const suggestedPackPrice = useRef<Record<string, string>>({});
  useEffect(() => {
    if (!isMultiUnit) return;
    const p = parseFloat(price);
    setUnitPrices(prev => {
      const next = { ...prev };
      units.forEach(u => {
        if (u.is_base_unit) { next[u.id] = price; return; }
        const suggested = p > 0 ? String(Math.round(p * (u.conversion_factor_to_base || 1) * 100) / 100) : '';
        const previous = suggestedPackPrice.current[u.id];
        if (!(next[u.id] || '').trim() || next[u.id] === previous) next[u.id] = suggested;
        suggestedPackPrice.current[u.id] = suggested;
      });
      return next;
    });
  }, [price, units, isMultiUnit]);

  // Load existing product-unit rows (name, barcode, price) when editing a product
  useEffect(() => {
    if (!product?.id) return;
    void resetTick;
    unitService.getProductUnits(product.id).then((rows) => {
      const priceMap: Record<string, string> = {};
      const nameMap: Record<string, string> = {};
      const barcodeMap: Record<string, string> = {};
      rows.forEach((r) => {
        if (r.price != null) priceMap[r.unit_id] = r.price.toString();
        if (r.name) nameMap[r.unit_id] = r.name;
        if (r.barcode) barcodeMap[r.unit_id] = r.barcode;
      });
      setUnitPrices(priceMap);
      setUnitVariantNames(nameMap);
      setUnitBarcodes(barcodeMap);
    }).catch(console.error);
  }, [product?.id]);

  // When editing a multi-unit product, break the product's base-unit current_stock down
  // into the units' own quantities: as many of the largest unit as fit, then the next,
  // and the base unit takes the remainder. Saving adds them back up (quantity × factor), so
  // the breakdown must sum to the stored stock: 144 pieces with a box of 12 seeds as
  // 12 boxes + 0 pieces, never 12 boxes + 144 pieces.
  useEffect(() => {
    if (!product?.id || units.length === 0) return;
    const baseStock = product.current_stock ?? 0;
    const baseMin = product.min_stock_level ?? 0;
    const stockMap: Record<string, string> = {};
    const minMap: Record<string, string> = {};
    const byFactorDesc = [...units].sort((a, b) => (b.conversion_factor_to_base || 1) - (a.conversion_factor_to_base || 1));
    let remaining = baseStock;
    byFactorDesc.forEach((unit) => {
      const factor = unit.conversion_factor_to_base || 1;
      const qty = unit.is_base_unit ? remaining : Math.floor(remaining / factor);
      stockMap[unit.id] = qty.toString();
      remaining -= qty * factor;
      // the minimum is kept in base units and only edited on the base unit
      minMap[unit.id] = unit.is_base_unit ? baseMin.toString() : '0';
    });
    setUnitStock(stockMap);
    setUnitMinStock(minMap);
  }, [product?.id, units]);

  const handleImageSelect = (file: any) => {
    // Handle file object properly for both web and mobile
    if (file instanceof File) {
      // Web: File object from browser
      setImageFile(file);
      setImageUrl(URL.createObjectURL(file)); // For preview
    } else if (file && typeof file === 'object' && 'uri' in file) {
      // Mobile: object with uri property
      setImageFile(file);
      setImageUrl(file.uri); // For preview
    } else if (typeof file === 'string') {
      // Fallback: direct string URI
      const fileObj = {
        uri: file,
        type: 'image/jpeg',
        name: `product_${Date.now()}.jpg`
      };
      setImageFile(fileObj);
      setImageUrl(file);
    }
  };

  const handleImageRemove = () => {
    setImageFile(null);
    setImageUrl('');
  };

  const validateBarcode = (value: string): boolean => {
    const cleaned = value.trim();
    // Optional: a product saved without one gets a generated barcode (see handleSave)
    if (!cleaned) {
      setBarcodeError('');
      return true;
    }
    if (!/^[0-9A-Za-z\-]+$/.test(cleaned)) {
      setBarcodeError('Barcode may only contain letters, digits, and hyphens');
      return false;
    }
    if (cleaned.length < 4 || cleaned.length > 50) {
      setBarcodeError('Barcode must be between 4 and 50 characters');
      return false;
    }
    setBarcodeError('');
    return true;
  };

  const validateUnitBarcode = (unitId: string, value: string): boolean => {
    const cleaned = value.trim();
    if (!cleaned) {
      // Optional: a missing variant barcode is generated when the product is saved
      setUnitBarcodeErrors(prev => ({ ...prev, [unitId]: '' }));
      return true;
    }
    if (!/^[0-9A-Za-z\-]+$/.test(cleaned)) {
      setUnitBarcodeErrors(prev => ({ ...prev, [unitId]: 'Barcode may only contain letters, digits, and hyphens' }));
      return false;
    }
    if (cleaned.length < 4 || cleaned.length > 50) {
      setUnitBarcodeErrors(prev => ({ ...prev, [unitId]: 'Barcode must be between 4 and 50 characters' }));
      return false;
    }
    setUnitBarcodeErrors(prev => ({ ...prev, [unitId]: '' }));
    return true;
  };

  const validateUnitVariantName = (unitId: string, value: string): boolean => {
    const cleaned = value.trim();
    if (!cleaned) {
      setUnitNameErrors(prev => ({ ...prev, [unitId]: 'Variant label is required' }));
      return false;
    }
    setUnitNameErrors(prev => ({ ...prev, [unitId]: '' }));
    return true;
  };

  const handleBarcodeChange = (value: string) => {
    setBarcode(value);
    setBarcodeError('');
    if (value) {
      validateBarcode(value);
    }
  };

  // Ask the server for a barcode nothing in this business uses, and drop it in the field.
  // Works for new products and for replacing an existing product's barcode.
  const handleGenerateBarcode = async (unitId?: string) => {
    if (!currentBusiness?.id) return;
    setGeneratingFor(unitId ?? 'product');
    try {
      const code = await productService.generateBarcode(currentBusiness.id);
      if (unitId) {
        setUnitBarcodes(prev => ({ ...prev, [unitId]: code }));
        validateUnitBarcode(unitId, code);
      } else {
        setBarcode(code);
        setBarcodeError('');
        validateBarcode(code);
      }
    } catch (error) {
      console.error('Error generating barcode:', error);
      Alert.alert('Error', 'Could not generate a barcode. Check your connection and try again.');
    } finally {
      setGeneratingFor(null);
    }
  };

  /**
   * Who already uses this barcode in the business, if anyone: the product that carries it
   * or the product whose unit variant carries it. null when it is free.
   */
  const findBarcodeOwner = async (code: string): Promise<any | null> => {
    if (!currentBusiness?.id || !code.trim()) return null;
    try {
      return await productService.searchByBarcode(code.trim(), currentBusiness.id);
    } catch (error) {
      console.warn('Barcode lookup failed:', error);
      return null;
    }
  };

  const handleBarcodeScanned = async (scannedBarcode: string) => {
    const unitId = scanningUnitId;
    setScanningUnitId(null);
    setShowBarcodeScanner(false);

    const owner = await findBarcodeOwner(scannedBarcode);

    // Adding a new product and the code is already in the catalogue: switch to editing
    // that product, with all its details loaded, instead of creating a duplicate.
    if (owner && !product) {
      setLoadedProduct(owner);
      Alert.alert(
        'Existing product',
        `"${owner.name}" already uses this barcode. Its details are loaded and saving will update it. Tap Reset to start a new product instead.`
      );
      return;
    }

    // Editing one product and the code belongs to another: refuse, so two products never share a barcode
    if (owner && product && owner.id !== product.id) {
      const message = `"${owner.name}" already uses this barcode`;
      if (unitId) setUnitBarcodeErrors(prev => ({ ...prev, [unitId]: message }));
      else setBarcodeError(message);
      Alert.alert('Barcode in use', `${message}. Scan a different code or edit that product instead.`);
      return;
    }

    if (unitId) {
      setUnitBarcodes(prev => ({ ...prev, [unitId]: scannedBarcode }));
      validateUnitBarcode(unitId, scannedBarcode);
    } else {
      setBarcode(scannedBarcode);
      setBarcodeError('');
      validateBarcode(scannedBarcode);
    }
  };

  /** A typed barcode is checked when the field is left, so the clash shows before saving. */
  const checkTypedBarcode = async (code: string, unitId?: string) => {
    const owner = await findBarcodeOwner(code);
    if (!owner || (product && owner.id === product.id)) return;
    const message = `"${owner.name}" already uses this barcode`;
    if (unitId) setUnitBarcodeErrors(prev => ({ ...prev, [unitId]: message }));
    else setBarcodeError(message);
  };

  /** Empties every field and goes back to adding a new product; when the form was opened on a product, restores that product. */
  const resetForm = () => {
    Alert.alert(
      'Reset form',
      productProp ? 'Discard your changes and reload the original product?' : 'Clear every field and start a new product?',
      [
        { text: 'Keep editing', style: 'cancel' },
        {
          text: 'Reset',
          style: 'destructive',
          onPress: () => {
            setLoadedProduct(null);
            setName('');
            setPrice('');
            setCost('');
            setCostReason('');
            setDescription('');
            setBarcode('');
            setBarcodeError('');
            setCurrentStock('');
            setMinStockLevel('');
            setImageFile(null);
            setImageUrl('');
            setSelectedCurrencyId(undefined);
            setSelectedUnitGroupId(undefined);
            setUnitPrices({});
            setUnitVariantNames({});
            setUnitBarcodes({});
            setUnitBarcodeErrors({});
            setUnitNameErrors({});
            setUnitStock({});
            setUnitMinStock({});
            setResetTick(t => t + 1);
          },
        },
      ]
    );
  };

  const handleSave = async () => {
    const isMultiUnit = Boolean(selectedUnitGroupId) && units.length > 0;

    if (!name.trim()) {
      Alert.alert('Error', isMultiUnit ? 'Product family name is required' : 'Product name is required');
      return;
    }
    if (!price.trim()) {
      Alert.alert('Error', 'Product price is required');
      return;
    }

    // Single-unit mode: the product itself owns the barcode. Most small shops have none, so an
    // empty field gets a generated one (the column is NOT NULL and scanning needs a code).
    let singleBarcode = barcode.trim();
    if (!isMultiUnit) {
      if (!validateBarcode(barcode)) {
        Alert.alert('Error', barcodeError || 'Barcodes may only contain letters, digits and hyphens');
        return;
      }
      if (!singleBarcode && currentBusiness?.id) {
        try {
          singleBarcode = await productService.generateBarcode(currentBusiness.id);
          setBarcode(singleBarcode);
        } catch (error) {
          console.error('Error generating barcode:', error);
          Alert.alert('Error', 'Could not create a barcode for the product. Check your connection and try again.');
          return;
        }
      }
    }

    // Multi-unit mode: each unit needs a label; a missing barcode is generated here
    const effectiveUnitBarcodes: Record<string, string> = { ...unitBarcodes };
    if (isMultiUnit) {
      // Wizard: a barcode typed or scanned on the first step belongs to the single item
      const baseForBarcode = units.find(u => u.is_base_unit);
      if (stepped && baseForBarcode && !(effectiveUnitBarcodes[baseForBarcode.id] || '').trim() && barcode.trim()) {
        effectiveUnitBarcodes[baseForBarcode.id] = barcode.trim();
      }
      let allValid = true;
      for (const unit of units) {
        if (!validateUnitVariantName(unit.id, unitVariantNames[unit.id] || '')) allValid = false;
        if (!validateUnitBarcode(unit.id, effectiveUnitBarcodes[unit.id] || '')) allValid = false;
      }
      if (!allValid) {
        Alert.alert('Error', 'Each unit variant needs a label, and barcodes may only contain letters, digits and hyphens');
        return;
      }
      if (currentBusiness?.id) {
        try {
          for (const unit of units) {
            if (!(effectiveUnitBarcodes[unit.id] || '').trim()) {
              let code = await productService.generateBarcode(currentBusiness.id);
              // the server only checks saved products, so avoid a clash inside this one
              while (Object.values(effectiveUnitBarcodes).some(b => b.trim().toUpperCase() === code.toUpperCase())) {
                code = await productService.generateBarcode(currentBusiness.id);
              }
              effectiveUnitBarcodes[unit.id] = code;
            }
          }
          setUnitBarcodes(effectiveUnitBarcodes);
        } catch (error) {
          console.error('Error generating variant barcodes:', error);
          Alert.alert('Error', 'Could not generate barcodes for the units. Check your connection and try again.');
          return;
        }
      }
      const barcodeList = units.map(u => (effectiveUnitBarcodes[u.id] || '').trim().toUpperCase());
      if (new Set(barcodeList).size !== barcodeList.length) {
        Alert.alert('Error', 'Each unit variant must have a unique barcode');
        return;
      }
    }

    let priceValue: number;
    if (isMultiUnit) {
      const baseUnit = units.find(u => u.is_base_unit) || units[units.length - 1];
      const basePriceStr = unitPrices[baseUnit.id];
      priceValue = parseFloat(basePriceStr || '0');
      if (isNaN(priceValue) || priceValue < 0) priceValue = 0;
    } else {
      priceValue = parseFloat(price);
      if (isNaN(priceValue) || priceValue < 0) {
        Alert.alert('Error', 'Please enter a valid price');
        return;
      }
    }

    // Compute stock in base units
    let stockValue: number;
    let minStockValue: number;

    if (isMultiUnit) {
      // Sum each unit's entered quantity × its conversion factor to arrive at base-unit totals.
      // Only the base unit contributes directly; larger units multiply up.
      stockValue = units.reduce((sum, unit) => {
        const qty = parseInt(unitStock[unit.id] || '0') || 0;
        return sum + qty * (unit.conversion_factor_to_base || 1);
      }, 0);
      // Min stock: use the base unit's threshold expressed in base units
      const baseUnit = units.find(u => u.is_base_unit) || units[units.length - 1];
      minStockValue = parseInt(unitMinStock[baseUnit.id] || '0') || 0;
    } else {
      stockValue = parseInt(currentStock) || 0;
      minStockValue = parseInt(minStockLevel) || 0;
    }
    // In the add-product flow stock comes from step 2, never from this form
    if (stepped) stockValue = 0;

    if (stockValue < 0 || minStockValue < 0) {
      Alert.alert('Error', 'Stock values cannot be negative');
      return;
    }

    if (!currentBusiness?.id) {
      Alert.alert('Error', 'No business currentBusiness found');
      return;
    }

    setLoading(true);
    try {
      let finalImageUrl = imageUrl;

      // Upload new image if selected
      if (imageFile) {
        setImageLoading(true);
        try {
          const uploadResult = await storageService.uploadProductImage(imageFile, product?.id);
          finalImageUrl = uploadResult.url;
        } catch (error) {
          console.error('Image upload error:', error);
          Alert.alert('Warning', 'Failed to upload image, but product will be saved without it');
        } finally {
          setImageLoading(false);
        }
      }

      // In multi-unit mode, the product-level barcode is not used for scanning
      // (each unit variant carries its own). We still persist something to
      // satisfy the NOT NULL column by reusing the base unit's barcode.
      let productBarcode = singleBarcode;
      if (isMultiUnit) {
        const baseUnit = units.find(u => u.is_base_unit) || units[units.length - 1];
        productBarcode = (effectiveUnitBarcodes[baseUnit.id] || '').trim();
      }

      const costValue = Math.max(0, parseFloat(cost) || 0);
      if (product && costChanged && !costReason.trim()) {
        Alert.alert(t('costLedger.costNotChanged'), t('costLedger.reasonRequired'));
        setLoading(false);
        return;
      }
      const productData = {
        name: name.trim(),
        price: priceValue,
        // cost is set here only when the product is first created; later it follows stock imports
        ...(product ? {} : { cost_per_unit: costValue }),
        description: description.trim() || undefined,
        barcode: productBarcode,
        current_stock: stockValue,
        min_stock_level: minStockValue,
        image_url: finalImageUrl || undefined,
        business_id: currentBusiness.id,
        currency_id: selectedCurrencyId || undefined,
        unit_group_id: selectedUnitGroupId || undefined,
      };

      let savedProduct;
      if (product) {
        // Stock is never overwritten on edit: the difference is posted as a
        // count correction so the stock_adjustments ledger stays complete.
        const { current_stock: _ignored, ...updates } = productData;
        const stockDelta = stockValue - (product.current_stock ?? 0);
        savedProduct = await productService.updateProduct(product.id, updates, currentBusiness.owner_user_id);
        if (stockDelta !== 0) {
          try {
            const adjustment = await stockAdjustmentService.adjust({
              businessId: currentBusiness.id,
              productId: product.id,
              quantity: stockDelta,
              reason: 'count',
              notes: 'Changed on the product form',
            });
            savedProduct = { ...(savedProduct as any), current_stock: adjustment.stock_after };
          } catch (adjustError: any) {
            Alert.alert(
              'Stock not changed',
              `The product was saved, but the stock change was not: ${adjustError?.message || 'only the owner or an admin can adjust stock.'}`
            );
          }
        }
        if (costChanged) {
          // A hand correction goes through the cost ledger with its reason; past sales keep their cost.
          try {
            const event = await productCostService.correct(product.id, costValue, costReason.trim());
            savedProduct = { ...(savedProduct as any), cost_per_unit: event.cost_after };
          } catch (costError: any) {
            Alert.alert(
              t('costLedger.costNotChanged'),
              `The product was saved, but the cost was not: ${costError?.message || t('costLedger.ownerOnly')}`
            );
          }
        }
      } else {
        savedProduct = await productService.createProduct(productData);
      }

      // Persist per-unit variants (name + barcode + price) when a unit group is assigned
      if (isMultiUnit && savedProduct?.id) {
        const rows = units.map(unit => ({
          unit_id: unit.id,
          name: (unitVariantNames[unit.id] || '').trim() || unit.name,
          barcode: (effectiveUnitBarcodes[unit.id] || '').trim(),
          price: unit.is_base_unit ? (parseFloat(price) || 0) : (parseFloat(unitPrices[unit.id] || '') || 0),
          currency_id: selectedCurrencyId || null,
        }));
        await unitService.setProductUnits(savedProduct.id, currentBusiness.id, rows);
      }

      // In the add-product flow step 2 follows straight away; no alert in between
      if (!stepped) {
        Alert.alert('Success', `Product ${product ? 'updated' : 'created'} successfully`);
      }
      onSave(savedProduct, { created: !product });
    } catch (error: any) {
      console.error('Error saving product:', error);
      const isDuplicateBarcode =
        error?.code === '23505' ||
        (typeof error?.message === 'string' &&
          (error.message.toLowerCase().includes('duplicate') ||
            error.message.toLowerCase().includes('unique')));
      if (isDuplicateBarcode) {
        setBarcodeError('This barcode is already used by another product');
        Alert.alert('Duplicate Barcode', 'Another product in this business already uses this barcode.');
      } else {
        Alert.alert('Error', `Failed to ${product ? 'update' : 'create'} product`);
      }
    } finally {
      setLoading(false);
    }
  };

  const baseUnit = units.find(u => u.is_base_unit);
  const packUnits = units.filter(u => !u.is_base_unit)
    .sort((a, b) => (a.conversion_factor_to_base || 1) - (b.conversion_factor_to_base || 1));
  // Wizard step 3 follows the choice on step 2; the chosen group's units may still be loading
  const wizardMulti = sellMode === 'packs';
  const packsReady = wizardMulti && !!baseUnit && units.every(u => u.unit_group_id === selectedUnitGroupId);

  const wizardNext = async () => {
    if (wizardStep === 1) {
      if (!name.trim()) {
        Alert.alert(t('productWizard.nameMissingTitle'), t('productWizard.nameMissing'));
        return;
      }
      if (barcodeError) {
        Alert.alert(t('productWizard.barcodeProblem'), barcodeError);
        return;
      }
      setWizardStep(2);
      return;
    }
    if (wizardStep === 2) {
      if (sellMode === 'single') {
        setSelectedUnitGroupId(undefined);
        setWizardStep(3);
        return;
      }
      const choice = unitGroups.length ? packChoice : 'new';
      if (!choice) {
        Alert.alert(t('productWizard.pickPackTitle'), t('productWizard.pickPackMessage'));
        return;
      }
      if (choice !== 'new') {
        setSelectedUnitGroupId(choice);
        setWizardStep(3);
        return;
      }
      const problem = packDraftProblem(packDraft);
      if (problem) {
        Alert.alert(t('productWizard.packIncomplete'), t(problem));
        return;
      }
      const draftUnits = packDraftToUnits(packDraft);
      const signature = JSON.stringify(draftUnits);
      if (createdPack?.signature === signature) {
        setSelectedUnitGroupId(createdPack.groupId);
        setWizardStep(3);
        return;
      }
      if (!currentBusiness?.id) return;
      setPackSaving(true);
      try {
        const { group } = await unitService.createUnitGroupWithUnits({
          business_id: currentBusiness.id,
          name: packDraftName(packDraft),
          units: draftUnits,
        });
        setCreatedPack({ signature, groupId: group.id });
        await reloadUnitGroups();
        // the new pack is listed from now on; keep it chosen if the owner comes back
        setPackChoice(group.id);
        setSelectedUnitGroupId(group.id);
        setWizardStep(3);
      } catch (error: any) {
        Alert.alert(t('productWizard.packSaveError'), error?.message || '');
      } finally {
        setPackSaving(false);
      }
      return;
    }
    if (wizardMulti && !packsReady) return;
    void handleSave();
  };

  const wizardBack = () => {
    if (wizardStep > 1) setWizardStep(wizardStep - 1);
    else onCancel();
  };

  const wizardTitles = [
    { title: t('productWizard.step1Title'), hint: t('productWizard.step1Hint') },
    { title: t('productWizard.step2Title', { name: name.trim() || t('productWizard.itemFallback') }), hint: t('productWizard.step2Hint') },
    { title: t('productWizard.step3Title'), hint: t('productWizard.step3Hint') },
  ][wizardStep - 1];
  const textColor = isDark ? '#f9fafb' : '#111827';
  const mutedColor = isDark ? '#9ca3af' : '#6b7280';

  return (
    <KeyboardAvoidingView 
      style={[styles.container, { backgroundColor: isDark ? '#111827' : '#f9fafb' }]}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <View style={[styles.header, stepped && { alignItems: 'flex-start' }]}>
        {stepped ? (
          <WizardHeader step={wizardStep} title={wizardTitles.title} hint={wizardTitles.hint} isDark={isDark} />
        ) : (
          <View style={{ flex: 1 }}>
            <Text style={[styles.title, { color: isDark ? '#f9fafb' : '#111827' }]}>
              {product ? 'Edit Product' : 'Add Product'}
            </Text>
          </View>
        )}
        <View style={styles.headerActions}>
          {!stepped && <TouchableOpacity
            style={[styles.resetButton, { backgroundColor: isDark ? '#374151' : '#f3f4f6' }]}
            onPress={resetForm}
            disabled={loading}
            accessibilityLabel="Reset form"
          >
            <RotateCcw size={16} color={isDark ? '#f9fafb' : '#374151'} />
            <Text style={[styles.resetButtonText, { color: isDark ? '#f9fafb' : '#374151' }]}>Reset</Text>
          </TouchableOpacity>}
          <TouchableOpacity style={styles.closeButton} onPress={onCancel}>
            <X size={24} color={isDark ? '#f9fafb' : '#111827'} />
          </TouchableOpacity>
        </View>
      </View>
      {loadedProduct && (
        <View style={[styles.loadedBanner, { backgroundColor: isDark ? '#1e3a5f' : '#eff6ff', borderColor: isDark ? '#2563eb' : '#bfdbfe' }]}>
          <Text style={[styles.loadedBannerText, { color: isDark ? '#bfdbfe' : '#1d4ed8' }]}>
            This barcode belongs to "{loadedProduct.name}". You are editing that product; Reset starts a new one.
          </Text>
        </View>
      )}

      {stepped ? (
      <ScrollView style={styles.content} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        {wizardStep === 1 && (
          <Card style={styles.form}>
            <Input
              label={t('productWizard.nameLabel')}
              value={name}
              onChangeText={setName}
              placeholder={t('productWizard.namePlaceholder')}
              required
            />
            <Input
              label={t('productWizard.barcodeLabel')}
              value={barcode}
              onChangeText={handleBarcodeChange}
              onBlur={() => { if (validateBarcode(barcode)) void checkTypedBarcode(barcode); }}
              placeholder={t('productWizard.barcodePlaceholder')}
              hint={barcodeError ? undefined : t('productWizard.barcodeHint')}
            />
            {barcodeError ? <Text style={styles.barcodeErrorText}>{barcodeError}</Text> : null}
            <View style={[styles.barcodeActions, { marginTop: -4, marginBottom: 20 }]}>
              <TouchableOpacity
                style={[styles.scanButton, styles.barcodeActionButton, { backgroundColor: isDark ? '#374151' : '#eff6ff' }]}
                onPress={() => setShowBarcodeScanner(true)}
                accessibilityRole="button"
              >
                <Barcode size={20} color="#2563eb" />
                <Text style={[styles.scanButtonText, { color: '#2563eb' }]}>{t('productWizard.scan')}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.scanButton, styles.barcodeActionButton, { backgroundColor: isDark ? '#374151' : '#eff6ff' }, generatingFor === 'product' && { opacity: 0.6 }]}
                onPress={() => handleGenerateBarcode()}
                disabled={generatingFor !== null}
                accessibilityRole="button"
              >
                <RefreshCw size={20} color="#2563eb" />
                <Text style={[styles.scanButtonText, { color: '#2563eb' }]}>
                  {generatingFor === 'product' ? t('productWizard.generating') : (barcode ? t('productWizard.generateNew') : t('productWizard.generate'))}
                </Text>
              </TouchableOpacity>
            </View>
            <Text style={[styles.wizardLabel, { color: textColor }]}>{t('productWizard.photoLabel')}</Text>
            <ImageUpload
              value={imageUrl}
              onImageSelect={handleImageSelect}
              onImageRemove={handleImageRemove}
              loading={imageLoading}
              placeholder={t('productWizard.photoPlaceholder')}
            />
            {showDescription ? (
              <Input
                label={t('productWizard.descriptionLabel')}
                value={description}
                onChangeText={setDescription}
                placeholder={t('productWizard.descriptionPlaceholder')}
                multiline
                numberOfLines={3}
              />
            ) : (
              <OptionalLink label={t('productWizard.addDescription')} onPress={() => setShowDescription(true)} />
            )}
          </Card>
        )}

        {wizardStep === 2 && (
          <View style={{ paddingBottom: 16 }}>
            <ChoiceCard
              title={t('productWizard.singleTitle')}
              hint={t('productWizard.singleHint')}
              selected={sellMode === 'single'}
              onPress={() => setSellMode('single')}
              isDark={isDark}
            />
            <ChoiceCard
              title={t('productWizard.packsTitle')}
              hint={t('productWizard.packsHint')}
              selected={sellMode === 'packs'}
              onPress={() => setSellMode('packs')}
              isDark={isDark}
            />
            {sellMode === 'packs' && (
              <View style={{ marginTop: 12 }}>
                {unitGroups.length > 0 && (
                  <>
                    <Text style={[styles.wizardLabel, { color: textColor }]}>{t('productWizard.pickPack')}</Text>
                    {unitGroups.map(group => (
                      <ChoiceCard
                        key={group.id}
                        title={group.name}
                        hint={groupSummaries[group.id]}
                        selected={packChoice === group.id}
                        onPress={() => setPackChoice(group.id)}
                        isDark={isDark}
                      />
                    ))}
                    <ChoiceCard
                      title={t('productWizard.newPack')}
                      hint={t('productWizard.newPackHint')}
                      selected={packChoice === 'new'}
                      onPress={() => setPackChoice('new')}
                      isDark={isDark}
                    />
                  </>
                )}
                {(unitGroups.length === 0 || packChoice === 'new') && (
                  <PackDraftEditor draft={packDraft} onChange={setPackDraft} isDark={isDark} />
                )}
              </View>
            )}
          </View>
        )}

        {wizardStep === 3 && (
          <Card style={styles.form}>
            {currencies.length > 1 && (
              <View style={styles.pickerRow}>
                <Text style={[styles.pickerLabel, { color: isDark ? '#d1d5db' : '#374151' }]}>{t('productWizard.currency')}</Text>
                <TouchableOpacity
                  style={[styles.pickerButton, { backgroundColor: isDark ? '#374151' : '#f3f4f6' }]}
                  onPress={() => setShowCurrencyPicker(true)}
                >
                  <Text style={[styles.pickerButtonText, { color: textColor }]}>
                    {selectedCurrencyId
                      ? currencies.find(c => c.id === selectedCurrencyId)?.code || 'Select'
                      : defaultCurrency?.code || 'Default'}
                  </Text>
                  <ChevronDown size={16} color={mutedColor} />
                </TouchableOpacity>
              </View>
            )}
            {wizardMulti && !packsReady ? (
              <Text style={[styles.hintText, { color: mutedColor }]}>{t('productWizard.loadingPacks')}</Text>
            ) : (
              <>
                <Input
                  label={wizardMulti ? t('productWizard.priceOf', { unit: baseUnit?.name }) : t('productWizard.priceLabel')}
                  value={price}
                  onChangeText={(v: string) => setPrice(decimalOnly(v))}
                  placeholder="0.00"
                  keyboardType="decimal-pad"
                  required
                />
                {wizardMulti && packUnits.map(unit => (
                  <Input
                    key={unit.id}
                    label={t('productWizard.priceOfPack', { unit: unit.name, count: unit.conversion_factor_to_base, base: baseUnit?.name })}
                    value={unitPrices[unit.id] || ''}
                    onChangeText={(val: string) => setUnitPrices(prev => ({ ...prev, [unit.id]: decimalOnly(val) }))}
                    placeholder="0.00"
                    keyboardType="decimal-pad"
                    hint={parseFloat(price) > 0 ? t('productWizard.packPriceHint', { count: unit.conversion_factor_to_base }) : undefined}
                  />
                ))}
                <Input
                  label={wizardMulti ? t('productWizard.costOf', { unit: baseUnit?.name }) : t('productWizard.costLabel')}
                  value={cost}
                  onChangeText={(v: string) => setCost(decimalOnly(v))}
                  placeholder="0.00"
                  keyboardType="decimal-pad"
                  hint={t('productWizard.costHint')}
                />
                <MarginHint price={price} cost={cost} isDark={isDark} unitName={baseUnit?.name} />
                <Input
                  label={wizardMulti ? t('productWizard.lowStockIn', { unit: baseUnit?.name }) : t('productWizard.lowStockLabel')}
                  value={wizardMulti && baseUnit ? (unitMinStock[baseUnit.id] || '') : minStockLevel}
                  onChangeText={(v: string) => {
                    const digits = digitsOnly(v);
                    if (wizardMulti && baseUnit) setUnitMinStock(prev => ({ ...prev, [baseUnit.id]: digits }));
                    else setMinStockLevel(digits);
                  }}
                  placeholder="0"
                  keyboardType="number-pad"
                  hint={t('productWizard.lowStockHint')}
                />
                {wizardMulti && (showPackBarcodes ? (
                  <View>
                    <Text style={[styles.wizardLabel, { color: textColor }]}>{t('productWizard.packBarcodes')}</Text>
                    {units.map(unit => (
                      <View key={unit.id}>
                        <View style={styles.wizardBarcodeRow}>
                          <View style={{ flex: 1 }}>
                            <Input
                              label={t('productWizard.barcodeFor', { unit: unit.name })}
                              value={unitBarcodes[unit.id] ?? (unit.is_base_unit ? barcode : '')}
                              onChangeText={(val: string) => {
                                setUnitBarcodes(prev => ({ ...prev, [unit.id]: val }));
                                validateUnitBarcode(unit.id, val);
                              }}
                              onBlur={() => { if (validateUnitBarcode(unit.id, unitBarcodes[unit.id] || '')) void checkTypedBarcode(unitBarcodes[unit.id] || '', unit.id); }}
                              placeholder={t('productWizard.barcodePlaceholder')}
                            />
                          </View>
                          <TouchableOpacity
                            style={[styles.wizardScanIcon, { backgroundColor: isDark ? '#374151' : '#eff6ff' }]}
                            onPress={() => { setScanningUnitId(unit.id); setShowBarcodeScanner(true); }}
                            accessibilityLabel={t('productWizard.scan')}
                          >
                            <Barcode size={20} color="#2563eb" />
                          </TouchableOpacity>
                          <TouchableOpacity
                            style={[styles.wizardScanIcon, { backgroundColor: isDark ? '#374151' : '#eff6ff' }, generatingFor === unit.id && { opacity: 0.6 }]}
                            onPress={() => handleGenerateBarcode(unit.id)}
                            disabled={generatingFor !== null}
                            accessibilityLabel={t('productWizard.generate')}
                          >
                            {generatingFor === unit.id ? <ActivityIndicator size="small" color="#2563eb" /> : <RefreshCw size={20} color="#2563eb" />}
                          </TouchableOpacity>
                        </View>
                        {unitBarcodeErrors[unit.id] ? <Text style={styles.barcodeErrorText}>{unitBarcodeErrors[unit.id]}</Text> : null}
                      </View>
                    ))}
                  </View>
                ) : (
                  <OptionalLink label={t('productWizard.addPackBarcodes')} onPress={() => setShowPackBarcodes(true)} />
                ))}
              </>
            )}
          </Card>
        )}
      </ScrollView>
      ) : (
      <ScrollView style={styles.content} showsVerticalScrollIndicator={false}>
        <Card style={styles.form}>
          {/* Image Upload */}
          {!compact && <ImageUpload
            value={imageUrl}
            onImageSelect={handleImageSelect}
            onImageRemove={handleImageRemove}
            loading={imageLoading}
            placeholder="Upload product image"
          />}

          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <Package size={20} color="#2563eb" />
              <Text style={[styles.sectionTitle, { color: isDark ? '#f9fafb' : '#111827' }]}>
                Basic Information
              </Text>
            </View>
            
            <Input
              label={isMultiUnit ? 'Product family name' : 'Product Name'}
              value={name}
              onChangeText={setName}
              placeholder={isMultiUnit ? 'e.g. Coca-Cola 500ml' : 'Enter product name'}
              required
            />
            {isMultiUnit ? (
              <Text style={[styles.hintText, { color: isDark ? '#9ca3af' : '#6b7280' }]}>
                This shared name will be shown with each variant, e.g. "{(name || 'Coca-Cola 500ml')} (Box)".
              </Text>
            ) : compact ? null : (
              <View>
                <Input
                  label="Barcode (optional)"
                  value={barcode}
                  onChangeText={handleBarcodeChange}
                  onBlur={() => { if (validateBarcode(barcode)) void checkTypedBarcode(barcode); }}
                  placeholder="Scan, type, or leave empty to generate one"
                />
                {barcodeError ? (
                  <Text style={styles.barcodeErrorText}>{barcodeError}</Text>
                ) : null}
                <View style={styles.barcodeActions}>
                  <TouchableOpacity
                    style={[styles.scanButton, styles.barcodeActionButton, { backgroundColor: isDark ? '#374151' : '#f3f4f6' }]}
                    onPress={() => setShowBarcodeScanner(true)}
                  >
                    <Barcode size={20} color="#2563eb" />
                    <Text style={[styles.scanButtonText, { color: '#2563eb' }]}>
                      Scan Barcode
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.scanButton, styles.barcodeActionButton, { backgroundColor: isDark ? '#374151' : '#f3f4f6' }, generatingFor === 'product' && { opacity: 0.6 }]}
                    onPress={() => handleGenerateBarcode()}
                    disabled={generatingFor !== null}
                  >
                    <RefreshCw size={20} color="#2563eb" />
                    <Text style={[styles.scanButtonText, { color: '#2563eb' }]}>
                      {generatingFor === 'product' ? 'Generating…' : (barcode ? 'Generate New' : 'Generate')}
                    </Text>
                  </TouchableOpacity>
                </View>
                <Text style={[styles.hintText, { color: isDark ? '#9ca3af' : '#6b7280' }]}>
                  Generate creates a barcode no other product in this business uses.
                </Text>
              </View>
            )}
          </View>

          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <DollarSign size={20} color="#059669" />
              <Text style={[styles.sectionTitle, { color: isDark ? '#f9fafb' : '#111827' }]}>
                Pricing
              </Text>
            </View>

            <View style={styles.pickerRow}>
              <Text style={[styles.pickerLabel, { color: isDark ? '#d1d5db' : '#374151' }]}>Currency</Text>
              <View style={styles.pickerActions}>
                <TouchableOpacity
                  style={[styles.pickerButton, { backgroundColor: isDark ? '#374151' : '#f3f4f6' }]}
                  onPress={() => setShowCurrencyPicker(true)}
                >
                  <Text style={[styles.pickerButtonText, { color: isDark ? '#f9fafb' : '#111827' }]}>
                    {selectedCurrencyId
                      ? currencies.find(c => c.id === selectedCurrencyId)?.code || 'Select'
                      : defaultCurrency?.code || 'Default'}
                  </Text>
                  <ChevronDown size={16} color={isDark ? '#9ca3af' : '#6b7280'} />
                </TouchableOpacity>
                {selectedCurrencyId && (
                  <TouchableOpacity
                    style={[styles.inlineIconButton, { backgroundColor: isDark ? '#374151' : '#eff6ff' }]}
                    onPress={() => {
                      const cur = currencies.find(c => c.id === selectedCurrencyId) || null;
                      setEditingCurrency(cur);
                      setShowCurrencyEditor(true);
                    }}
                    accessibilityLabel="Edit currency"
                  >
                    <Pencil size={16} color="#2563eb" />
                  </TouchableOpacity>
                )}
                <TouchableOpacity
                  style={[styles.inlineIconButton, { backgroundColor: isDark ? '#374151' : '#eff6ff' }]}
                  onPress={() => {
                    setEditingCurrency(null);
                    setShowCurrencyEditor(true);
                  }}
                  accessibilityLabel="Add currency"
                >
                  <Plus size={16} color="#2563eb" />
                </TouchableOpacity>
              </View>
            </View>

            <Input
              label={isMultiUnit ? `Price per ${(units.find(u => u.is_base_unit)?.name || 'base unit')}` : 'Price'}
              value={price}
              onChangeText={(v: string) => setPrice(decimalOnly(v))}
              placeholder="0.00"
              keyboardType="decimal-pad"
              required
            />
            {!compact && (!product || !isStaff) && (
              <Input
                label={isMultiUnit ? 'Cost per base unit' : 'Cost per unit'}
                value={cost}
                onChangeText={(v: string) => setCost(decimalOnly(v))}
                placeholder="0.00"
                keyboardType="decimal-pad"
                hint={product
                  ? 'Moving average of what one unit cost you. Stock arrivals update it; change it here only to correct a mistake.'
                  : 'What one unit costs you. Used for profit reports; 0 when left empty. Stock imports update it later.'}
              />
            )}
            {(() => {
              const pv = parseFloat(price); const cv = parseFloat(cost);
              if (!(pv > 0) || !(cv > 0)) return null;
              const margin = ((pv - cv) / pv) * 100;
              const warn = cv > pv ? 'Cost is above the price: every sale loses money.'
                : margin > 95 ? 'Margin above 95%: check that the cost is per unit, not per pack.' : null;
              return (
                <Text style={[styles.hintText, { color: warn ? '#b45309' : (isDark ? '#9ca3af' : '#6b7280'), marginTop: -8, marginBottom: 12 }]}>
                  {warn ?? `Margin ${margin.toFixed(1)}% (${(pv - cv).toFixed(2)} per unit)`}
                </Text>
              );
            })()}
            {product && !isStaff && costChanged && (
              <Input
                label={t('costLedger.reasonLabel')}
                value={costReason}
                onChangeText={setCostReason}
                placeholder={t('costLedger.reasonPlaceholder')}
                hint={t('costLedger.pastSalesNote')}
                required
              />
            )}
            {isMultiUnit && (
              <Text style={[styles.hintText, { color: isDark ? '#9ca3af' : '#6b7280' }]}>
                Pack prices below start at this price × the pack size; change any of them.
              </Text>
            )}
          </View>

          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <BarChart3 size={20} color="#8b5cf6" />
              <Text style={[styles.sectionTitle, { color: isDark ? '#f9fafb' : '#111827' }]}>
                Stock Management
              </Text>
            </View>

            {isMultiUnit ? (
              <View style={[styles.unitStockCard, { backgroundColor: isDark ? '#1f2937' : '#f8fafc', borderColor: isDark ? '#374151' : '#e2e8f0' }]}>
                <Text style={[styles.unitStockLabel, { color: isDark ? '#f9fafb' : '#111827' }]}>
                  Total stock: {units.reduce((sum, u) => sum + ((parseInt(unitStock[u.id] || '0') || 0) * (u.conversion_factor_to_base || 1)), 0)} {baseUnit?.name || 'base units'}
                </Text>
                <Text style={[styles.unitStockHint, { color: isDark ? '#9ca3af' : '#6b7280', marginBottom: 0 }]}>
                  Enter how many of each pack size you have under Packs below; they add up here.{product ? ' Changes to stock are recorded as a count correction.' : ''}
                </Text>
                {product && onRestock && <RestockLink onPress={() => onRestock(product)} isDark={isDark} label={t('productFlow.restockLink')} />}
              </View>
            ) : (
              <>
                <Input
                  label="Current Stock"
                  value={currentStock}
                  onChangeText={(v: string) => setCurrentStock(digitsOnly(v))}
                  placeholder="0"
                  keyboardType="number-pad"
                  hint={product ? 'Changes are recorded as a count correction' : (compact ? t('productForm.stockHint') : undefined)}
                />
                {product && onRestock && <RestockLink onPress={() => onRestock(product)} isDark={isDark} label={t('productFlow.restockLink')} />}
                {!compact && <Input
                  label="Minimum Stock Level"
                  value={minStockLevel}
                  onChangeText={(v: string) => setMinStockLevel(digitsOnly(v))}
                  placeholder="0"
                  keyboardType="number-pad"
                />}
              </>
            )}
          </View>

          {compact ? (
            <TouchableOpacity
              style={[styles.moreDetailsButton, { borderColor: isDark ? '#374151' : '#e5e7eb' }]}
              onPress={() => setShowDetails(true)}
              accessibilityRole="button"
            >
              <View style={{ flex: 1 }}>
                <Text style={[styles.moreDetailsTitle, { color: '#2563eb' }]}>{t('productForm.moreDetails')}</Text>
                <Text style={[styles.moreDetailsHint, { color: isDark ? '#9ca3af' : '#6b7280' }]}>{t('productForm.moreDetailsHint')}</Text>
              </View>
              <ChevronDown size={20} color="#2563eb" />
            </TouchableOpacity>
          ) : (
          <>
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <Layers size={20} color="#0891b2" />
              <Text style={[styles.sectionTitle, { color: isDark ? '#f9fafb' : '#111827' }]}>
                Packs
              </Text>
            </View>

            <View style={styles.pickerRow}>
              <Text style={[styles.pickerLabel, { color: isDark ? '#d1d5db' : '#374151' }]}>Sold in packs</Text>
              <View style={styles.pickerActions}>
                <TouchableOpacity
                  style={[styles.pickerButton, { backgroundColor: isDark ? '#374151' : '#f3f4f6' }]}
                  onPress={() => setShowUnitGroupPicker(true)}
                >
                  <Text style={[styles.pickerButtonText, { color: isDark ? '#f9fafb' : '#111827' }]}>
                    {selectedUnitGroupId
                      ? unitGroups.find(g => g.id === selectedUnitGroupId)?.name || 'Select'
                      : 'No, one at a time'}
                  </Text>
                  <ChevronDown size={16} color={isDark ? '#9ca3af' : '#6b7280'} />
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.inlineIconButton, { backgroundColor: isDark ? '#374151' : '#eff6ff' }]}
                  onPress={() => setShowUnitGroupEditor(true)}
                  accessibilityLabel="Add pack size"
                >
                  <Plus size={16} color="#2563eb" />
                </TouchableOpacity>
              </View>
            </View>

            {selectedUnitGroupId && groupSummaries[selectedUnitGroupId] ? (
              <Text style={[styles.hintText, { color: isDark ? '#9ca3af' : '#6b7280' }]}>{groupSummaries[selectedUnitGroupId]}</Text>
            ) : null}
            {selectedUnitGroupId && units.length > 0 && (
              <View style={styles.unitPricesSection}>
                {units.map((unit) => (
                  <View
                    key={unit.id}
                    style={[styles.unitCard, { backgroundColor: isDark ? '#1f2937' : '#f8fafc', borderColor: isDark ? '#374151' : '#e2e8f0' }]}
                  >
                    <View style={styles.unitCardHeader}>
                      <Text style={[styles.unitPriceName, { color: isDark ? '#f9fafb' : '#111827' }]}>
                        {(unitVariantNames[unit.id] || unit.name).trim()}
                      </Text>
                      <Text style={[styles.unitPriceDetail, { color: isDark ? '#9ca3af' : '#6b7280' }]}>
                        {unit.is_base_unit ? 'Single item' : `${unit.conversion_factor_to_base} ${baseUnit?.name || 'items'}`}
                      </Text>
                    </View>

                    <View style={styles.unitCardFields}>
                      <View style={styles.unitCardField}>
                        {unit.is_base_unit ? (
                          <Input
                            label="Price"
                            value={price}
                            editable={false}
                            hint="Same as the price above"
                          />
                        ) : (
                          <Input
                            label={`Price per ${(unitVariantNames[unit.id] || unit.name).trim()}`}
                            value={unitPrices[unit.id] || ''}
                            onChangeText={(val: string) => setUnitPrices(prev => ({ ...prev, [unit.id]: decimalOnly(val) }))}
                            placeholder="0.00"
                            keyboardType="decimal-pad"
                            hint={parseFloat(price) > 0 ? `${unit.conversion_factor_to_base} × ${price}` : undefined}
                          />
                        )}
                      </View>
                      <View style={styles.unitCardField}>
                        <Input
                          label={`Quantity (${(unitVariantNames[unit.id] || unit.name).trim()})`}
                          value={unitStock[unit.id] || ''}
                          onChangeText={(val: string) =>
                            setUnitStock(prev => ({ ...prev, [unit.id]: val.replace(/[^\d]/g, '') }))
                          }
                          placeholder="0"
                          keyboardType="number-pad"
                        />
                      </View>
                    </View>
                    {/* Live arithmetic as the user types */}
                    <Text style={[styles.hintText, { color: isDark ? '#9ca3af' : '#6b7280', marginTop: -8 }]}>
                      {unit.is_base_unit
                        ? `Total stock: ${units.reduce((sum, u) => sum + ((parseInt(unitStock[u.id] || '0') || 0) * (u.conversion_factor_to_base || 1)), 0)} ${(unitVariantNames[unit.id] || unit.name).trim()} (${units.filter(u => !u.is_base_unit).map(u => `${parseInt(unitStock[u.id] || '0') || 0} ${(unitVariantNames[u.id] || u.name).trim()}`).concat([`${parseInt(unitStock[unit.id] || '0') || 0} loose`]).join(' + ')})`
                        : `${parseInt(unitStock[unit.id] || '0') || 0} × ${unit.conversion_factor_to_base} = ${(parseInt(unitStock[unit.id] || '0') || 0) * (unit.conversion_factor_to_base || 1)} ${baseUnit?.name || 'base units'}`}
                    </Text>
                    {unit.is_base_unit && (
                      <Input
                        label="Minimum stock (base units)"
                        value={unitMinStock[unit.id] || ''}
                        onChangeText={(val: string) =>
                          setUnitMinStock(prev => ({ ...prev, [unit.id]: val.replace(/[^\d]/g, '') }))
                        }
                        placeholder="0"
                        keyboardType="number-pad"
                      />
                    )}

                    {(openUnitExtras[unit.id] || unitNameErrors[unit.id] || unitBarcodeErrors[unit.id]) ? (
                      <View style={styles.unitExtras}>
                      <Input
                        label={`Name shown for this size (e.g. ${unit.name})`}
                        value={unitVariantNames[unit.id] || ''}
                        onChangeText={(val: string) => {
                          setUnitVariantNames(prev => ({ ...prev, [unit.id]: val }));
                          validateUnitVariantName(unit.id, val);
                        }}
                        onBlur={() => validateUnitVariantName(unit.id, unitVariantNames[unit.id] || '')}
                        placeholder={unit.name}
                        required
                      />
                      {unitNameErrors[unit.id] ? (
                        <Text style={styles.barcodeErrorText}>{unitNameErrors[unit.id]}</Text>
                      ) : (
                        <Text style={[styles.hintText, { color: isDark ? '#9ca3af' : '#6b7280' }]}>
                          Shown after the family name, e.g. "{(name || 'Coca-Cola').trim()} ({(unitVariantNames[unit.id] || unit.name).trim()})".
                        </Text>
                      )}

                      <Input
                        label="Barcode (optional, made on save if empty)"
                        value={unitBarcodes[unit.id] || ''}
                        onChangeText={(val: string) => {
                          setUnitBarcodes(prev => ({ ...prev, [unit.id]: val }));
                          validateUnitBarcode(unit.id, val);
                        }}
                        onBlur={() => { if (validateUnitBarcode(unit.id, unitBarcodes[unit.id] || '')) void checkTypedBarcode(unitBarcodes[unit.id] || '', unit.id); }}
                        placeholder="Scan or enter"
                      />
                      {unitBarcodeErrors[unit.id] ? (
                        <Text style={styles.barcodeErrorText}>{unitBarcodeErrors[unit.id]}</Text>
                      ) : null}
                      {/* Full-width row so the two buttons never squeeze or wrap */}
                      <View style={styles.barcodeActions}>
                        <TouchableOpacity
                          style={[styles.scanButton, styles.barcodeActionButton, { backgroundColor: isDark ? '#374151' : '#eff6ff' }]}
                          onPress={() => {
                            setScanningUnitId(unit.id);
                            setShowBarcodeScanner(true);
                          }}
                        >
                          <Barcode size={18} color="#2563eb" />
                          <Text style={[styles.scanButtonText, { color: '#2563eb' }]} numberOfLines={1}>Scan</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={[styles.scanButton, styles.barcodeActionButton, { backgroundColor: isDark ? '#374151' : '#eff6ff' }, generatingFor === unit.id && { opacity: 0.6 }]}
                          onPress={() => handleGenerateBarcode(unit.id)}
                          disabled={generatingFor !== null}
                        >
                          <RefreshCw size={18} color="#2563eb" />
                          <Text style={[styles.scanButtonText, { color: '#2563eb' }]} numberOfLines={1}>
                            {generatingFor === unit.id ? 'Generating…' : 'Generate'}
                          </Text>
                        </TouchableOpacity>
                      </View>
                      </View>
                    ) : (
                      <TouchableOpacity
                        style={styles.unitExtrasToggle}
                        onPress={() => setOpenUnitExtras(prev => ({ ...prev, [unit.id]: true }))}
                        accessibilityRole="button"
                      >
                        <Text style={styles.unitExtrasToggleText} numberOfLines={1}>
                          Name and barcode{unitBarcodes[unit.id] ? ` · ${unitBarcodes[unit.id]}` : ''}
                        </Text>
                        <ChevronDown size={16} color="#2563eb" />
                      </TouchableOpacity>
                    )}
                  </View>
                ))}
              </View>
            )}
          </View>

          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <FileText size={20} color="#ea580c" />
              <Text style={[styles.sectionTitle, { color: isDark ? '#f9fafb' : '#111827' }]}>
                Description
              </Text>
            </View>
            
            <Input
              label="Product Description"
              value={description}
              onChangeText={setDescription}
              placeholder="Describe your product"
              multiline
              numberOfLines={4}
            />
          </View>
          {!product && !selectedUnitGroupId && (
            <TouchableOpacity style={styles.fewerDetailsButton} onPress={() => setShowDetails(false)} accessibilityRole="button">
              <Text style={[styles.moreDetailsTitle, { color: '#2563eb' }]}>{t('productForm.fewerDetails')}</Text>
              <ChevronUp size={18} color="#2563eb" />
            </TouchableOpacity>
          )}
          </>
          )}
        </Card>
      </ScrollView>
      )}

      {stepped ? (
        <View style={styles.footer}>
          <Button
            title={wizardStep === 1 ? t('common.cancel', 'Cancel') : t('productWizard.back')}
            variant="outline"
            onPress={wizardBack}
            disabled={loading || packSaving}
            style={styles.footerButton}
          />
          <Button
            title={wizardStep === 3 ? t('productFlow.next') : t('productWizard.next')}
            onPress={() => { void wizardNext(); }}
            loading={loading || packSaving}
            style={wizardStep === 3 ? styles.footerButtonWide : styles.footerButton}
          />
        </View>
      ) : (
      <View style={styles.footer}>
        <Button
          title="Cancel"
          variant="outline"
          onPress={onCancel}
          style={styles.footerButton}
        />
        <Button
          title={product ? 'Update Product' : 'Add Product'}
          onPress={handleSave}
          loading={loading}
          style={styles.footerButton}
        />
      </View>
      )}

      {/* Barcode Scanner Modal */}
      <Modal
        visible={showBarcodeScanner}
        animationType="slide"
        onRequestClose={() => setShowBarcodeScanner(false)}
      >
        <BarcodeScanner
          onBarcodeScan={handleBarcodeScanned}
          onClose={() => setShowBarcodeScanner(false)}
        />
      </Modal>

      {/* Currency Picker Modal */}
      <Modal
        visible={showCurrencyPicker}
        transparent
        animationType="fade"
        onRequestClose={() => setShowCurrencyPicker(false)}
      >
        <TouchableOpacity
          style={styles.modalOverlay}
          activeOpacity={1}
          onPress={() => setShowCurrencyPicker(false)}
        >
          <View style={[styles.pickerModal, { backgroundColor: isDark ? '#1f2937' : '#ffffff' }]}>
            <Text style={[styles.pickerModalTitle, { color: isDark ? '#f9fafb' : '#111827' }]}>
              Select Currency
            </Text>
            <ScrollView style={styles.pickerScrollView}>
              {currencies.map((currency) => (
                <TouchableOpacity
                  key={currency.id}
                  style={[
                    styles.pickerOption,
                    { backgroundColor: selectedCurrencyId === currency.id ? (isDark ? '#374151' : '#eff6ff') : 'transparent' },
                  ]}
                  onPress={() => {
                    setSelectedCurrencyId(currency.id);
                    setShowCurrencyPicker(false);
                  }}
                >
                  <Text style={[styles.pickerOptionText, { color: isDark ? '#f9fafb' : '#111827' }]}>
                    {currency.symbol} {currency.code} - {currency.name}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>
        </TouchableOpacity>
      </Modal>

      {/* Unit Group Picker Modal */}
      <Modal
        visible={showUnitGroupPicker}
        transparent
        animationType="fade"
        onRequestClose={() => setShowUnitGroupPicker(false)}
      >
        <TouchableOpacity
          style={styles.modalOverlay}
          activeOpacity={1}
          onPress={() => setShowUnitGroupPicker(false)}
        >
          <View style={[styles.pickerModal, { backgroundColor: isDark ? '#1f2937' : '#ffffff' }]}>
            <Text style={[styles.pickerModalTitle, { color: isDark ? '#f9fafb' : '#111827' }]}>
              Sold in packs?
            </Text>
            <ScrollView style={styles.pickerScrollView}>
              <TouchableOpacity
                style={[
                  styles.pickerOption,
                  { backgroundColor: !selectedUnitGroupId ? (isDark ? '#374151' : '#eff6ff') : 'transparent' },
                ]}
                onPress={() => {
                  setSelectedUnitGroupId(undefined);
                  setShowUnitGroupPicker(false);
                }}
              >
                <Text style={[styles.pickerOptionText, { color: isDark ? '#f9fafb' : '#111827' }]}>
                  No, one at a time
                </Text>
              </TouchableOpacity>
              {unitGroups.map((group) => (
                <TouchableOpacity
                  key={group.id}
                  style={[
                    styles.pickerOption,
                    { backgroundColor: selectedUnitGroupId === group.id ? (isDark ? '#374151' : '#eff6ff') : 'transparent' },
                  ]}
                  onPress={() => {
                    setSelectedUnitGroupId(group.id);
                    setShowUnitGroupPicker(false);
                  }}
                >
                  <Text style={[styles.pickerOptionText, { color: isDark ? '#f9fafb' : '#111827' }]}>
                    {group.name}
                  </Text>
                  {groupSummaries[group.id] ? (
                    <Text style={[styles.pickerHint, { color: isDark ? '#9ca3af' : '#6b7280', textAlign: 'left', marginTop: 2, paddingVertical: 0, fontStyle: 'normal' }]}>
                      {groupSummaries[group.id]}
                    </Text>
                  ) : null}
                </TouchableOpacity>
              ))}
              <Text style={[styles.pickerHint, { color: isDark ? '#9ca3af' : '#6b7280' }]}>
                Tap + next to the picker to add a new pack size
              </Text>
            </ScrollView>
          </View>
        </TouchableOpacity>
      </Modal>

      <CurrencyEditorModal
        visible={showCurrencyEditor}
        businessId={currentBusiness?.id || ''}
        currency={editingCurrency}
        onClose={() => setShowCurrencyEditor(false)}
        onSaved={(saved) => {
          refreshCurrencies();
          setSelectedCurrencyId(saved.id);
          setShowCurrencyEditor(false);
        }}
      />

      <UnitGroupEditorModal
        visible={showUnitGroupEditor}
        businessId={currentBusiness?.id || ''}
        onClose={() => setShowUnitGroupEditor(false)}
        onSaved={async (saved) => {
          await reloadUnitGroups();
          setSelectedUnitGroupId(saved.id);
          setShowUnitGroupEditor(false);
        }}
      />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  moreDetailsButton: { flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1, borderRadius: 10, padding: 14, marginTop: 4 },
  moreDetailsTitle: { fontSize: 15, fontWeight: '600' },
  moreDetailsHint: { fontSize: 12, marginTop: 2 },
  stepLabel: { fontSize: 12, fontWeight: '700', color: '#2563eb', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 2 },
  restockLink: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, marginTop: -4, marginBottom: 12 },
  restockLinkText: { flex: 1, fontSize: 14, fontWeight: '600', color: '#2563eb' },
  footerButtonWide: { flex: 1.4 },
  unitExtras: { marginTop: 4 },
  unitExtrasToggle: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 8 },
  unitExtrasToggleText: { flex: 1, color: '#2563eb', fontWeight: '600', fontSize: 14 },
  wizardLabel: { fontSize: 14, fontWeight: '600', marginBottom: 8 },
  wizardBarcodeRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  wizardScanIcon: { width: 48, height: 48, borderRadius: 10, alignItems: 'center', justifyContent: 'center', marginBottom: 16 },
  fewerDetailsButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 12 },
  container: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 60,
    paddingBottom: 16,
  },
  title: {
    fontSize: 20,
    fontWeight: 'bold',
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  resetButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 999,
  },
  resetButtonText: {
    fontSize: 13,
    fontWeight: '600',
  },
  loadedBanner: {
    marginHorizontal: 16,
    marginBottom: 8,
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
  },
  loadedBannerText: {
    fontSize: 13,
    lineHeight: 18,
  },
  closeButton: {
    padding: 8,
  },
  content: {
    flex: 1,
    paddingHorizontal: 16,
  },
  form: {
    padding: 20,
  },
  section: {
    marginBottom: 24,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 16,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '600',
    marginLeft: 8,
  },
  footer: {
    flexDirection: 'row',
    padding: 16,
    gap: 12,
  },
  footerButton: {
    flex: 1,
  },
  barcodeActions: {
    flexDirection: 'row',
    gap: 8,
  },
  barcodeActionButton: {
    flex: 1,
  },
  scanButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 8,
    marginTop: 8,
    gap: 8,
  },
  scanButtonText: {
    fontSize: 14,
    fontWeight: '600',
  },
  barcodeErrorText: {
    color: '#ef4444',
    fontSize: 12,
    marginTop: 4,
  },
  hintText: {
    fontSize: 12,
    lineHeight: 16,
    marginTop: 4,
    marginBottom: 4,
  },
  pickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  pickerLabel: {
    fontSize: 14,
    fontWeight: '500',
  },
  pickerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  pickerButton: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 8,
    gap: 6,
  },
  inlineIconButton: {
    padding: 8,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pickerButtonText: {
    fontSize: 14,
    fontWeight: '500',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  pickerModal: {
    width: '100%',
    maxHeight: 400,
    borderRadius: 12,
    padding: 16,
  },
  pickerModalTitle: {
    fontSize: 18,
    fontWeight: '600',
    marginBottom: 12,
    textAlign: 'center',
  },
  pickerScrollView: {
    maxHeight: 320,
  },
  pickerOption: {
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 8,
  },
  pickerOptionText: {
    fontSize: 15,
  },
  pickerHint: {
    fontSize: 12,
    textAlign: 'center',
    paddingVertical: 12,
    fontStyle: 'italic',
  },
  unitPricesSection: {
    marginTop: 12,
    gap: 12,
  },
  unitStockCard: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    marginBottom: 10,
  },
  unitStockLabel: {
    fontSize: 14,
    fontWeight: '600',
    marginBottom: 2,
  },
  unitStockHint: {
    fontSize: 11,
    marginBottom: 8,
  },
  unitStockRow: {
    flexDirection: 'row',
    gap: 10,
  },
  unitStockField: {
    flex: 1,
  },
  unitCard: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    marginBottom: 4,
  },
  unitCardHeader: {
    marginBottom: 8,
  },
  unitPriceName: {
    fontSize: 14,
    fontWeight: '600',
  },
  unitPriceDetail: {
    fontSize: 12,
    marginTop: 2,
  },
  unitCardFields: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 10,
  },
  unitCardField: {
    flex: 1,
  },
});