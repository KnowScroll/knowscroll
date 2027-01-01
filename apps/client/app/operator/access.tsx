import { AccessScreen } from '../../features/access-panel/access-screen';

/** `/operator/access`: who sees which part of the app (#1132, D-522). Members of the group `admin` only. */
export default function OperatorAccess() {
  return <AccessScreen />;
}
