import { AdminConsole } from "@/components/AdminConsole";
import { PageTransition } from "@/components/MotionPrimitives";
import { Navbar } from "@/components/Navbar";

export default function AdminPage() {
  return (
    <div className="min-h-screen">
      <Navbar />
      <PageTransition>
        <AdminConsole />
      </PageTransition>
    </div>
  );
}
