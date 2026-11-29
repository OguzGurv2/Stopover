import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Inject,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import {
  API_ROUTES,
  HTTP_HEADER,
  ServiceError,
  cancelReservationInputSchema,
  createReservationInputSchema,
  idempotencyKeySchema,
  listReservationsQuerySchema,
} from '@stopover/contracts';
import { DatabaseService } from './database/database.service.js';
import { parse } from './http.js';

@Controller()
export class ReservationsController {
  constructor(@Inject(DatabaseService) private readonly db: DatabaseService) {}

  @Post(API_ROUTES.createReservation.path)
  create(@Body() body: unknown, @Headers(HTTP_HEADER.idempotencyKey.toLowerCase()) key: unknown) {
    return this.db.createReservation(parse(createReservationInputSchema, body), {
      idempotencyKey: parse(idempotencyKeySchema, key),
    });
  }

  @Get(API_ROUTES.listReservations.path)
  list(@Query() params: unknown) {
    return this.db.listReservations(parse(listReservationsQuerySchema, params));
  }

  @Post(API_ROUTES.cancelReservation.path)
  @HttpCode(200)
  cancel(@Param('reservationId') reservationId: string, @Body() body: unknown) {
    const input = parse(cancelReservationInputSchema, body);
    if (input.reservationId !== reservationId) {
      throw ServiceError.validation([{ path: 'reservationId', message: 'Must match the URL' }]);
    }
    return this.db.cancelReservation(input);
  }
}
