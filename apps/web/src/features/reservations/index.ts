/**
 * Reservations feature: review and confirm a booking, list and cancel trips. Depends on the
 * marketplace feature only through its public index. Routes import their page entries
 * directly (`booking/booking-flow`, `trips/trips-page`), as in the marketplace feature.
 */
export type { BookingFlowProps, BookingStay } from './booking/booking-flow';
export type { TripStay } from './trips/trips-page';
export { cancellationExplanation, refundSentence } from './booking/cancellation-copy';
