// GENERATED from electron/preload.js by scripts/generate-renderer-api.js. Do not edit by hand.
// Products and variants; Categories
import { bridgeMethod } from './bridge.js';

export const addProductWithVariant = bridgeMethod('addProductWithVariant');
export const addVariantsBulk = bridgeMethod('addVariantsBulk');
export const addVariantToProduct = bridgeMethod('addVariantToProduct');
export const getAllProductsWithVariants = bridgeMethod('getAllProductsWithVariants');
export const getByBarcode = bridgeMethod('getByBarcode');
export const getProductByBarcode = bridgeMethod('getProductByBarcode');
export const updateProduct = bridgeMethod('updateProduct');
export const deleteProduct = bridgeMethod('deleteProduct');
export const updateVariant = bridgeMethod('updateVariant');
export const deleteVariant = bridgeMethod('deleteVariant');
export const selectProductImage = bridgeMethod('selectProductImage');
export const getProductChangeLog = bridgeMethod('getProductChangeLog');
export const getProductEditAccess = bridgeMethod('getProductEditAccess');
export const unlockProductEditing = bridgeMethod('unlockProductEditing');
export const lockProductEditing = bridgeMethod('lockProductEditing');
export const getAllCategories = bridgeMethod('getAllCategories');
