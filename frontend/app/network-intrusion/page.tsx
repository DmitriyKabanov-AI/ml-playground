"use client";
import { ScenarioShell } from "@/components/classification/ScenarioShell";
import IntrusionPage from "@/components/intrusion/IntrusionPage";

export default function Page() {
  return <ScenarioShell task="network_intrusion" heading="Network Intrusion"><IntrusionPage /></ScenarioShell>;
}
