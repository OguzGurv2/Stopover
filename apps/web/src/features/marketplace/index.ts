/**
 * Marketplace feature: the pieces other features may reuse (cards, illustrations, prices,
 * cancellation terms). Other modules import from here only, never from files inside the folder.
 *
 * Route components are not exported here on purpose. Each route in `app/` imports its page
 * entry directly (`search/search-page`, `details/stay-details`): a shared barrel would attach
 * every page's client components to every route's bundle.
 */
export type { DestinationOption } from './search/search-form';
export { StayCard, type StayCardVariant, type StayCardProps } from './components/stay-card';
export { PriceBreakdown } from './components/price-breakdown';
export { CancellationTerms, describeLocation, RatingSummary } from './components/stay-facts';
export { StayIllustration } from './illustration/stay-illustration';
export { describeFacade, facadeSpec, type FacadeInput } from './illustration/facade';
export { cardPhoto, STOCK_PHOTOS, type StockPhoto } from './media/photos';
export { PhotoCredit, StayPhoto } from './media/stay-photo';
