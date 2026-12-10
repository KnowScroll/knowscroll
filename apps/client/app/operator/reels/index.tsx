import { ReelOrdersScreen } from '../../../features/operator-reels/reel-orders-screen';

/** `/operator/reels`: the cutroom-v2 Reel orders and their attempts (#913). Operators only; read-only; not linked from any reader's screen. */
export default function OperatorReels() {
  return <ReelOrdersScreen />;
}
