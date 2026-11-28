/**
 * Marketplace feature: search, results, stay details and the visual pieces other features may
 * reuse. Other modules import from here only, never from files inside the folder.
 */
export { SearchPage, StaticSearchPage, type SearchPageProps } from './search/search-page';
export type { DestinationOption } from './search/search-form';
export { StayDetails, type StayDetailsData } from './details/stay-details';
export { StayCard, type StayCardVariant, type StayCardProps } from './components/stay-card';
export { PriceBreakdown } from './components/price-breakdown';
export { CancellationTerms, describeLocation, RatingSummary } from './components/stay-facts';
export { StayIllustration } from './illustration/stay-illustration';
export { describeFacade, facadeSpec, type FacadeInput } from './illustration/facade';
