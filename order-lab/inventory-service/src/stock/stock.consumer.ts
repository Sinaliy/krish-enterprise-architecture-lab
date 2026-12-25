
import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
} from '@nestjs/common';

import { randomUUID } from 'node:crypto';

import { KafkaService } from '../messaging/kafka.service.js';

import {
  InventoryResult,
  OrderPlaced,
  TOPICS,
} from '../messaging/events.js';

import { StockService } from './stock.service.js';

/**
 * STAGE 3: Inventory reacts to Kafka events
 * instead of being called directly over HTTP.
 */
@Injectable()
export class StockConsumer implements OnApplicationBootstrap {
  private readonly logger = new Logger(StockConsumer.name);

  constructor(
    private readonly kafka: KafkaService,
    private readonly stock: StockService,
  ) {}

  async onApplicationBootstrap() {
    await this.kafka.subscribe<OrderPlaced>(
      'inventory-service',
      TOPICS.ordersPlaced,
      (event) => this.handle(event),
    );
  }

  private async handle(event: OrderPlaced) {
    // 1. Try to reserve the requested stock.
    const result = await this.stock.reserve(
      event.orderId,
      event.sku,
      event.quantity,
    );

    // 2. Prepare the result event.
    const reply: InventoryResult = {
      eventId: randomUUID(),
      type:
        result.status === 'RESERVED'
          ? 'StockReserved'
          : 'StockRejected',
      occurredAt: new Date().toISOString(),
      orderId: event.orderId,
      reason: result.reason,
    };

    // 3. Publish the result back to Kafka.
    await this.kafka.publish([
      {
        topic: TOPICS.inventoryResults,
        key: event.orderId,
        value: reply,
      },
    ]);

    this.logger.log(
      `${event.orderId}: ${result.status}${
        result.duplicate ? ' (duplicate)' : ''
      }`,
    );
  }
}
