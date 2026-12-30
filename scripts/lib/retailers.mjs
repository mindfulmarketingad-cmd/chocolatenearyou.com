/**
 * General retailers that sell candy on the side but are not chocolate shops,
 * chocolatiers or candy stores. Chocolate-focused chains (Lindt, Godiva,
 * See's, Rocky Mountain Chocolate Factory, Kilwins and similar) are kept.
 *
 * Identification uses the listing name plus Google category / subtypes.
 */

const CHOCOLATE_KEEP = /\b(lindt|godiva|see'?s(?:\s+cand(?:y|ies))?|rocky mountain chocolate|kilwins|ghirardelli|hershey'?s?|fannie may|russell stover|lolli\s*(?:&|and)\s*pops|it'?s\s*sugar|rocket fizz|dylan'?s candy|sugarfina|jacques torres)\b/i;

/** Dollar, discount, pharmacy, big-box, convenience and similar chains. */
const RETAILER_NAME = /\b(five below|dollar tree|dollar general|family dollar|walgreens|cvs(?:\s+pharmacy)?|walmart(?:\s+bakery)?|target|7-eleven|7 eleven|popshelf|big lots|ollie'?s|circle k|rite aid|costco|sam'?s club|99 cents only|dg market)\b/i;

const RETAILER_CATEGORY = /^(variety store|discount store|dollar store|pharmacy|drugstore|department store)$/i;

export function isGeneralRetailer(listing) {
  const name = String(listing?.name || '');
  if (!name || CHOCOLATE_KEEP.test(name)) return false;
  if (RETAILER_NAME.test(name)) return true;

  const category = String(listing?.category || '').trim();
  if (RETAILER_CATEGORY.test(category) && !/\b(candy|chocolate|chocolatier|confection|fudge|sweet)/i.test(name)) {
    return true;
  }
  return false;
}

export function retailerReason(listing) {
  const name = String(listing?.name || '');
  if (RETAILER_NAME.test(name)) return `chain name: ${name}`;
  const category = String(listing?.category || '').trim();
  if (RETAILER_CATEGORY.test(category)) return `category: ${category}`;
  return 'general retailer';
}
