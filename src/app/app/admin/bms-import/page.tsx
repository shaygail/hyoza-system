import { AdminNav } from "@/components/admin/admin-nav";
import { BmsImportPanel } from "@/components/admin/bms-import-panel";

export default function AdminBmsImportPage() {
  return (
    <div className="space-y-6">
      <AdminNav />
      <BmsImportPanel />
    </div>
  );
}
