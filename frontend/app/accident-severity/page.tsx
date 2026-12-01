"use client";
import { ScenarioShell } from "@/components/classification/ScenarioShell";
import AccidentsPage from "@/components/accidents/AccidentsPage";

export default function Page() {
  return <ScenarioShell task="accident_severity" heading="US Accidents"><AccidentsPage /></ScenarioShell>;
}
