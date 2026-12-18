'use strict';

const ORDER_STATUS = Object.freeze({
  ORDER_PLACED: 'order_placed', PAYMENT_PENDING: 'payment_pending', PAYMENT_FAILED: 'payment_failed',
  CONFIRMED: 'confirmed', REJECTED: 'rejected', PROCESSING: 'processing', READY_FOR_DISPATCH: 'ready_for_dispatch',
  ASSIGNED: 'assigned', ACCEPTED: 'accepted', PICKED_UP: 'picked_up', OUT_FOR_DELIVERY: 'out_for_delivery',
  DELIVERY_ATTEMPTED: 'delivery_attempted', RESCHEDULED: 'rescheduled', RETURN_INITIATED: 'return_initiated',
  RETURNED: 'returned', DELIVERED: 'delivered', CANCELLED: 'cancelled'
});

const COLLECTION_STATUS = Object.freeze({ PENDING: 'pending', PARTIAL: 'partial', COLLECTED: 'collected', DISCREPANCY: 'discrepancy', WAIVED: 'waived' });
const SETTLEMENT_STATUS = Object.freeze({ DRAFT: 'draft', SUBMITTED: 'submitted', PARTIALLY_RECEIVED: 'partially_received', RECEIVED: 'received', DISPUTED: 'disputed', CANCELLED: 'cancelled' });
const EVENT_TYPES = Object.freeze(['assigned','accepted','rejected','picked_up','out_for_delivery','otp_generated','otp_verified','delivery_attempted','rescheduled','return_initiated','returned','delivered']);

const TRANSITIONS = Object.freeze({
  confirmed: ['processing','rejected'], processing: ['ready_for_dispatch'], ready_for_dispatch: ['assigned'],
  assigned: ['accepted','assigned'], accepted: ['picked_up'], picked_up: ['out_for_delivery'],
  out_for_delivery: ['delivered','delivery_attempted','rescheduled','return_initiated'],
  delivery_attempted: ['out_for_delivery','rescheduled','return_initiated'], rescheduled: ['out_for_delivery'],
  return_initiated: ['returned'],
});


module.exports = { ORDER_STATUS, COLLECTION_STATUS, SETTLEMENT_STATUS, EVENT_TYPES, TRANSITIONS };
