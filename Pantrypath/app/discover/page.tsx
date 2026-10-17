import PantryPath from '../../components/PantryPathDatabase';
import { bootstrapDiscovery } from '../../lib/catalog';
import { discoveryKey, type DiscoveryInput } from '../../lib/discovery';

export const dynamic = 'force-dynamic';

const initialInput: DiscoveryInput = {
  have: [],
  selected: [],
  haveNot: [],
  asked: [],
  cuisine: null,
  mood: {},
  strictMode: false,
  page: 0,
  pageSize: 10,
};

export default async function DiscoverPage() {
  let initialData;
  try {
    initialData = await bootstrapDiscovery();
  } catch {
    // Client retry keeps discovery recoverable when the database has a transient cold-start failure.
  }
  return (
    <PantryPath
      initialData={initialData}
      initialKey={initialData ? discoveryKey(initialInput) : undefined}
    />
  );
}
