import type { Metadata } from "next";
import { Employer } from "@/components/Employer";

export const metadata: Metadata = {
  title: "AprilSe for employers · check pay and tax before payroll closes (demo)",
  description: "A Mesa BSL concept for SalarySe: finds tax errors in a payroll file before it closes, with the working for each. Sample company data.",
};

export default function Page() {
  return <Employer />;
}
