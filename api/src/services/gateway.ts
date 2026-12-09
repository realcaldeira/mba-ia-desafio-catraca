import { config } from '../config.js';

export type GatewayDecision = 'confirmed' | 'declined';

export interface GatewayEvaluation {
  decision: GatewayDecision;
  delayMs: number;
}

function randomBetween(min: number, max: number): number {
  const low = Math.min(min, max);
  const high = Math.max(min, max);
  return Math.floor(low + Math.random() * (high - low + 1));
}

export function evaluateCardForGateway(cardNumber: string): GatewayEvaluation {
  const suffix = cardNumber.slice(-4);
  const fastDelay = () =>
    randomBetween(config.gatewayFastMinMs, config.gatewayFastMaxMs);
  const slowDelay = () =>
    randomBetween(config.gatewaySlowMinMs, config.gatewaySlowMaxMs);

  switch (suffix) {
    case '0001':
      return { decision: 'confirmed', delayMs: fastDelay() };
    case '0002':
      return { decision: 'declined', delayMs: fastDelay() };
    case '0003':
      return { decision: 'confirmed', delayMs: slowDelay() };
    case '0004':
      return { decision: 'declined', delayMs: slowDelay() };
    default:
      return { decision: 'declined', delayMs: fastDelay() };
  }
}
