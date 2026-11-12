"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Card } from "@/components/ui";
import DocumentUploader from "@/components/DocumentUploader";
import { api } from "@/lib/api";

export default function UploadToLeasePage() {
  const params = useParams();
  const leaseId = Number(params.id);
  const [name, setName] = useState("");

  useEffect(() => {
    fetch(api(`/leases/${leaseId}`)).then((r) => r.json()).then((d) => setName(d.property_name ?? ""));
  }, [leaseId]);

  return (
    <div className="max-w-2xl mx-auto px-10 py-12">
      <Link href={`/leases/${leaseId}`} className="inline-flex items-center gap-1.5 text-sm text-ink-soft hover:text-ink mb-6">
        <ArrowLeft size={14} /> Back to lease
      </Link>
      <p className="text-[11px] font-semibold text-brass tracking-wider uppercase mb-2">Add documents</p>
      <h1 className="font-serif text-3xl text-ink mb-8">{name || "Lease"}</h1>
      <Card className="p-8">
        <DocumentUploader leaseId={leaseId} />
      </Card>
    </div>
  );
}