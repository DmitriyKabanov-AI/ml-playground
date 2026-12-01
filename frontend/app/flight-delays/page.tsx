"use client";
import { ScenarioShell } from "@/components/classification/ScenarioShell";
import FlightDelaysPage from "@/components/flights/FlightDelaysPage";

export default function Page() {
  return <ScenarioShell task="flight_delays" heading="Flight Delays"><FlightDelaysPage /></ScenarioShell>;
}
