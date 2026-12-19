import { VaultTabs } from '../components/VaultTabs';
import { AuditChainPanel } from '../components/AuditChainPanel';
import { useApp } from '../context/AppContext';

export function AuditChainPage() {
  const { profile } = useApp();
  return (
    <div className="space-y-5">
      <VaultTabs active="audit" />
      <AuditChainPanel lockerId={profile.id} />
    </div>
  );
}
