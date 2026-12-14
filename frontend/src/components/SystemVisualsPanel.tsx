import { ArrowRight, ChevronDown, ChevronUp, Eye, GitBranch, Layers, UserCheck } from "lucide-react";
import React, { useEffect, useMemo, useState } from "react";
import { useI18n } from "../context/LanguageContext";
import { useProjectWorkspace } from "../context/ProjectContext";
import type { ProjectDetail, Requirement } from "../types";

type ModuleVisualKind =
  | "registration_form"
  | "dashboard_cards"
  | "calendar_scheduler"
  | "medical_records"
  | "rx_lab_workflow"
  | "billing_ledger"
  | "inventory_table"
  | "fleet_map"
  | "production_wallboard"
  | "catalog_cart"
  | "portal_roster"
  | "conceptual_note";

interface ModuleTemplateRule {
  id: string;
  domainTags: string[]; // "healthcare", "logistics", "education", "manufacturing", "retail", "core"
  moduleName: string;
  explanation: string;
  actor: string;
  actions: string[];
  inputs: string[];
  outputs: string[];
  visualKind: ModuleVisualKind;
  regex: RegExp;
}

interface GeneratedSketchModule {
  id: string;
  moduleName: string;
  explanation: string;
  actor: string;
  actions: string[];
  inputs: string[];
  outputs: string[];
  visualKind: ModuleVisualKind;
  linkedReqs: Requirement[];
  dependencies: string[];
  isConfirmed: boolean;
  isConceptualOnly: boolean;
}

const MODULE_RULES: ModuleTemplateRule[] = [
  // Healthcare & Hospitals
  {
    id: "hc-patient-reg",
    domainTags: ["healthcare"],
    moduleName: "Patient Registration & Profile Management",
    explanation: "Onboards patients, captures demographics, consent, and insurance details before care.",
    actor: "Patient / Front-Desk Receptionist",
    actions: ["Register Patient", "Verify Contact/ID", "Update Allergies"],
    inputs: ["Demographics", "Contact Details", "Insurance ID / Consent"],
    outputs: ["Unique Patient Profile", "Check-In Pass"],
    visualKind: "registration_form",
    regex: /\b(patient registration|register patient|intake|onboarding|patient profile|patient portal|insurance card|check-in)\b/i,
  },
  {
    id: "hc-doctor-dash",
    domainTags: ["healthcare"],
    moduleName: "Doctor Consultation Dashboard",
    explanation: "Displays daily outpatient queue, triage vitals, and quick consultation launch.",
    actor: "Doctor / Clinician",
    actions: ["View Queue", "Open Consultation", "Review Vitals"],
    inputs: ["Daily Appointments", "Nurse Vitals", "Visit Reason"],
    outputs: ["Consultation Notes", "Updated Queue Status"],
    visualKind: "dashboard_cards",
    regex: /\b(doctor|physician|clinician|consultation|opd|triage|telehealth|video visit)\b/i,
  },
  {
    id: "hc-appointments",
    domainTags: ["healthcare"],
    moduleName: "Appointment Scheduling",
    explanation: "Lets patients or staff book, reschedule, and confirm clinic time slots without double-booking.",
    actor: "Patient / Receptionist",
    actions: ["Select Doctor & Slot", "Reschedule", "Send Reminder"],
    inputs: ["Doctor Availability", "Preferred Time Slot"],
    outputs: ["Confirmed Appointment", "SMS / Email Reminder"],
    visualKind: "calendar_scheduler",
    regex: /\b(appointment|book|booking|slot|schedule|visit date|reschedule)\b/i,
  },
  {
    id: "hc-emr",
    domainTags: ["healthcare"],
    moduleName: "Electronic Medical Records (EMR)",
    explanation: "Maintains encrypted longitudinal medical history, diagnoses, and visit summaries.",
    actor: "Doctor / Medical Records Staff",
    actions: ["View History", "Add Clinical Note", "Inspect Audit Log"],
    inputs: ["Past Diagnoses", "Clinical Observations", "HIPAA Access Token"],
    outputs: ["Versioned EHR Timeline", "Signed Visit Record"],
    visualKind: "medical_records",
    regex: /\b(emr|ehr|electronic medical record|medical record|patient history|diagnosis|hipaa|clinical note|patient record)\b/i,
  },
  {
    id: "hc-rx",
    domainTags: ["healthcare"],
    moduleName: "Digital Prescriptions",
    explanation: "Generates structured medication orders with dosage, duration, and interaction checks.",
    actor: "Doctor",
    actions: ["Prescribe Medicine", "Set Dosage & Days", "Send to Pharmacy"],
    inputs: ["Drug Selection", "Dosage Frequency", "Allergy Check"],
    outputs: ["Digital Prescription PDF", "Pharmacy Dispense Order"],
    visualKind: "rx_lab_workflow",
    regex: /\b(prescription|prescribe|dosage|rx|medication order|e-prescription)\b/i,
  },
  {
    id: "hc-lab",
    domainTags: ["healthcare"],
    moduleName: "Laboratory Management",
    explanation: "Tracks diagnostic test orders, specimen status, and verified lab report uploads.",
    actor: "Lab Technician / Doctor",
    actions: ["Log Sample", "Enter Test Result", "Publish Lab PDF"],
    inputs: ["Lab Test Request", "Sample Barcode", "Instrument Findings"],
    outputs: ["Diagnostic Report", "Doctor Result Alert"],
    visualKind: "rx_lab_workflow",
    regex: /\b(lab|laboratory|diagnostic|blood test|pathology|radiology|lab report|test result)\b/i,
  },
  {
    id: "hc-pharmacy",
    domainTags: ["healthcare"],
    moduleName: "Pharmacy & Medicine Dispensing",
    explanation: "Matches active prescriptions against medicine stock, batch expiry, and dispensing queue.",
    actor: "Pharmacist",
    actions: ["Verify Rx", "Deduct Batch Stock", "Mark Dispensed"],
    inputs: ["Prescription Order", "Batch Expiry & Stock"],
    outputs: ["Dispensed Medicine Receipt", "Low-Stock Restock Alert"],
    visualKind: "inventory_table",
    regex: /\b(pharmacy|pharmacist|dispense|medicine stock|drug inventory|batch expiry)\b/i,
  },
  {
    id: "hc-billing",
    domainTags: ["healthcare"],
    moduleName: "Hospital Billing & Payments",
    explanation: "Consolidates consultation, lab, and pharmacy charges into itemized patient invoices.",
    actor: "Billing Clerk / Patient",
    actions: ["Generate Bill", "Apply Tax / Claim", "Record Payment"],
    inputs: ["Consultation Fee", "Lab & Pharmacy Charges", "Payment Mode"],
    outputs: ["Itemized Patient Receipt", "Daily Settlement Ledger"],
    visualKind: "billing_ledger",
    regex: /\b(billing|invoice|pay|payment|receipt|insurance claim|fee|checkout|stripe|razorpay|cash)\b/i,
  },
  {
    id: "hc-admin-branch",
    domainTags: ["healthcare"],
    moduleName: "Hospital Administration & Multi-Branch Control",
    explanation: "Governs staff roles, branch-level occupancy, duty rosters, and clinic audit oversight.",
    actor: "Hospital Administrator",
    actions: ["Manage Staff Roles", "Compare Branches", "Export Compliance Audit"],
    inputs: ["Branch Locations", "Role Permissions", "Occupancy Metrics"],
    outputs: ["Branch KPI Summary", "Staff Access Policy"],
    visualKind: "dashboard_cards",
    regex: /\b(multi-branch|multiple clinic|multiple branch|branch|hospital admin|administrator|ward|bed|staff roster|rbac)\b/i,
  },

  // Logistics & Fleet Management
  {
    id: "log-fleet",
    domainTags: ["logistics"],
    moduleName: "Fleet & Vehicle Tracking",
    explanation: "Monitors active vehicle locations, driver assignments, and vehicle health status.",
    actor: "Fleet Dispatcher / Operations Manager",
    actions: ["Track GPS Pin", "Assign Driver", "Inspect Vehicle Status"],
    inputs: ["GPS Telemetry", "Vehicle ID & Capacity", "Driver Shift"],
    outputs: ["Live Fleet Map State", "Idle / Delay Alert"],
    visualKind: "fleet_map",
    regex: /\b(fleet|vehicle|truck|driver|gps|location|telemetry|tracking)\b/i,
  },
  {
    id: "log-delivery",
    domainTags: ["logistics"],
    moduleName: "Delivery & Shipment Management",
    explanation: "Tracks shipments from pickup confirmation through proof of delivery (POD) or exceptions.",
    actor: "Courier / Customer / Dispatcher",
    actions: ["Update Milestone", "Capture POD Signature", "Handle Failed Delivery"],
    inputs: ["Waybill / Consignment ID", "Recipient Details", "Delivery Photo/OTP"],
    outputs: ["Live Tracking Link", "Proof of Delivery Record"],
    visualKind: "fleet_map",
    regex: /\b(delivery|shipment|parcel|consignment|dispatch|pickup|proof of delivery|pod|failed delivery)\b/i,
  },
  {
    id: "log-route",
    domainTags: ["logistics"],
    moduleName: "Route Planning & Dispatch",
    explanation: "Organizes stops by zone and delivery window to minimize transit delays.",
    actor: "Dispatch Coordinator",
    actions: ["Sequence Stops", "Assign Trip Manifest", "Re-route Delays"],
    inputs: ["Destination Addresses", "Time Windows", "Load Weight"],
    outputs: ["Optimized Stop Manifest", "Estimated Arrival Time"],
    visualKind: "calendar_scheduler",
    regex: /\b(route|routing|dispatch plan|stop sequence|eta|transit window|trip)\b/i,
  },
  {
    id: "log-warehouse",
    domainTags: ["logistics"],
    moduleName: "Warehouse & Stock Operations",
    explanation: "Manages inbound dock receipts, bin locations, barcode scans, and outbound packing.",
    actor: "Warehouse Operator",
    actions: ["Scan Inbound Pallet", "Pick & Pack Order", "Flag Damaged Stock"],
    inputs: ["Barcode Scan", "SKU Bin Location", "Packing List"],
    outputs: ["Updated Inventory Count", "Outbound Dispatch Label"],
    visualKind: "inventory_table",
    regex: /\b(warehouse|hub|dock|pallet|barcode|bin|inbound|outbound|packing|stock)\b/i,
  },

  // Education & College Events
  {
    id: "edu-portal",
    domainTags: ["education"],
    moduleName: "Student & Participant Portal",
    explanation: "Gives students a personal view for registered sessions, materials, and schedules.",
    actor: "Student / Participant",
    actions: ["Sign Up / Enroll", "View Schedule", "Download Materials"],
    inputs: ["Student ID / Email", "Selected Course or Event"],
    outputs: ["Personalized Pass / Schedule", "Participation History"],
    visualKind: "portal_roster",
    regex: /\b(student portal|participant|student|learner|enroll|registration|pass|ticket|college)\b/i,
  },
  {
    id: "edu-course-event",
    domainTags: ["education"],
    moduleName: "Course & Event Management",
    explanation: "Lets coordinators publish events or course modules, capacities, venues, and announcements.",
    actor: "Faculty / Event Coordinator",
    actions: ["Create Session", "Set Capacity & Venue", "Publish Update"],
    inputs: ["Event / Course Details", "Speaker / Faculty", "Room Capacity"],
    outputs: ["Public Event / Course Catalogue", "Roster List"],
    visualKind: "calendar_scheduler",
    regex: /\b(event|fest|workshop|course|curriculum|module|timetable|syllabus|speaker|venue)\b/i,
  },
  {
    id: "edu-attendance",
    domainTags: ["education"],
    moduleName: "Attendance & Check-In Tracking",
    explanation: "Records session attendance or QR check-ins for eligibility and certificates.",
    actor: "Coordinator / Faculty / Volunteer",
    actions: ["Scan QR / Mark Present", "Review Absences", "Export Sheet"],
    inputs: ["Check-In QR / Student ID", "Session Slot"],
    outputs: ["Attendance Ledger", "Certificate Eligibility Flag"],
    visualKind: "inventory_table",
    regex: /\b(attendance|check-in|qr code|present|absent|volunteer|certificate)\b/i,
  },
  {
    id: "edu-exam",
    domainTags: ["education"],
    moduleName: "Assessment, Grading & Results",
    explanation: "Administers timed quizzes or judging rubrics and computes verified scores.",
    actor: "Faculty / Evaluator / Judge",
    actions: ["Publish Quiz / Rubric", "Grade Submissions", "Release Scorecards"],
    inputs: ["Question Bank / Criteria", "Student Submissions"],
    outputs: ["Graded Scorecard", "Cohort Rank / Analytics"],
    visualKind: "dashboard_cards",
    regex: /\b(exam|examination|quiz|test|assessment|grade|grading|score|mark|result|judging)\b/i,
  },

  // Manufacturing & Industrial
  {
    id: "mfg-production",
    domainTags: ["manufacturing"],
    moduleName: "Production Line Monitoring & Alerts",
    explanation: "Displays live shift throughput, machine cycle status, and anomaly alerts.",
    actor: "Plant Supervisor / Line Operator",
    actions: ["Monitor Thresholds", "Acknowledge Alert", "Log Shift Output"],
    inputs: ["Machine Sensors / Cycle Count", "Shift Schedule"],
    outputs: ["Line Status Wallboard", "Downtime Incident Alert"],
    visualKind: "production_wallboard",
    regex: /\b(production|monitor|wallboard|shift|line|oee|throughput|downtime|alert|sensor|telemetry)\b/i,
  },
  {
    id: "mfg-inventory",
    domainTags: ["manufacturing"],
    moduleName: "Raw Material & Work-in-Progress Inventory",
    explanation: "Tracks bill-of-materials batches, reorder points, and finished goods storage.",
    actor: "Inventory Storekeeper / Planner",
    actions: ["Issue Raw Material", "Track Lot Number", "Trigger Reorder"],
    inputs: ["BOM Batch Quantity", "Supplier Lot ID"],
    outputs: ["Material Stock Ledger", "Low-Stock Purchase Request"],
    visualKind: "inventory_table",
    regex: /\b(material|raw material|inventory|bom|stock|lot|batch|work order|warehouse)\b/i,
  },
  {
    id: "mfg-qc",
    domainTags: ["manufacturing"],
    moduleName: "Quality Control & Inspection",
    explanation: "Captures pass/fail tolerance measurements and isolates defective batches before dispatch.",
    actor: "Quality Inspector",
    actions: ["Run Inspection Checklist", "Record Defect Code", "Quarantine Batch"],
    inputs: ["Sample Measurement", "Tolerance Spec"],
    outputs: ["QC Pass Certificate", "Non-Conformance Report"],
    visualKind: "rx_lab_workflow",
    regex: /\b(quality|qc|inspect|inspection|defect|tolerance|audit|reject)\b/i,
  },
  {
    id: "mfg-machine",
    domainTags: ["manufacturing"],
    moduleName: "Machine & Preventive Maintenance",
    explanation: "Schedules routine equipment calibration and logs repair tickets when faults occur.",
    actor: "Maintenance Engineer",
    actions: ["Schedule PM", "Open Breakdown Ticket", "Log Spare Parts"],
    inputs: ["Machine Operating Hours", "Fault Code"],
    outputs: ["Maintenance Schedule", "MTTR Repair Log"],
    visualKind: "calendar_scheduler",
    regex: /\b(machine|equipment|maintenance|breakdown|calibration|repair|spare)\b/i,
  },

  // Retail & E-Commerce
  {
    id: "ret-catalogue",
    domainTags: ["retail"],
    moduleName: "Product Catalogue & Search",
    explanation: "Displays searchable products, pricing tiers, variants, and real-time availability.",
    actor: "Shopper / Merchandiser",
    actions: ["Search & Filter", "Compare Variants", "Edit SKU Details"],
    inputs: ["Product SKU, Photos & Price", "Category Filters"],
    outputs: ["Filterable Storefront Grid", "Product Detail View"],
    visualKind: "catalog_cart",
    regex: /\b(catalog|catalogue|product|browse|search|item|sku|storefront|merchandise)\b/i,
  },
  {
    id: "ret-cart",
    domainTags: ["retail"],
    moduleName: "Shopping Cart & Quantity Rules",
    explanation: "Aggregates selected items, bulk discounts, taxes, and delivery address selection.",
    actor: "Customer / Buyer",
    actions: ["Add to Cart", "Adjust Quantities", "Apply Promo / GST"],
    inputs: ["Selected SKUs", "Quantity & Address"],
    outputs: ["Validated Order Summary", "Tax & Total Calculation"],
    visualKind: "catalog_cart",
    regex: /\b(cart|bag|basket|wishlist|promo|discount|bulk pricing|wholesale)\b/i,
  },
  {
    id: "ret-checkout",
    domainTags: ["retail"],
    moduleName: "Checkout & Payment Rules",
    explanation: "Handles payment selection or cash-on-delivery confirmation with itemized invoice output.",
    actor: "Customer",
    actions: ["Choose Payment / COD", "Confirm Order", "Download Invoice"],
    inputs: ["Order Total", "Chosen Payment Method"],
    outputs: ["Confirmed Order Number", "Customer Invoice"],
    visualKind: "billing_ledger",
    regex: /\b(checkout|pay|payment|stripe|razorpay|upi|cash only|cash on delivery|invoice|cod)\b/i,
  },
  {
    id: "ret-orders",
    domainTags: ["retail"],
    moduleName: "Order & Fulfillment Management",
    explanation: "Manages order queues, packing status transitions, returns, and stock deductions.",
    actor: "Store Admin / Fulfillment Staff",
    actions: ["Confirm Order", "Mark Dispatched", "Process Refund"],
    inputs: ["Incoming Paid Orders", "Warehouse Stock"],
    outputs: ["Status Updates", "Updated Stock Levels"],
    visualKind: "inventory_table",
    regex: /\b(order|fulfill|fulfillment|refund|return|stock deduct|track order)\b/i,
  },
];

function detectDomainKey(domainName: string): string {
  const low = (domainName || "").toLowerCase();
  if (/(health|hospital|clinic|medical|telehealth|pharma)/.test(low)) return "healthcare";
  if (/(logistic|fleet|transport|shipping|courier|delivery|supply)/.test(low)) return "logistics";
  if (/(edu|school|college|campus|event|learning|university)/.test(low)) return "education";
  if (/(manufact|factory|plant|industrial|production)/.test(low)) return "manufacturing";
  if (/(retail|commerce|store|shop|wholesale|bookstore|marketplace)/.test(low)) return "retail";
  return "custom";
}

function deriveDynamicModules(project: ProjectDetail): {
  modules: GeneratedSketchModule[];
  flowSteps: string[];
} {
  const domKey = detectDomainKey(project.domain);
  const allReqs = (project.requirements || []).filter((r) => (r.approval_status || "") !== "rejected");
  const primaryReqs = allReqs.filter(
    (r) =>
      r.requirement_type !== "schedule_constraint" &&
      r.requirement_type !== "budget_constraint" &&
      r.status !== "suggested"
  );
  const candidateReqs = primaryReqs.length > 0 ? primaryReqs : allReqs;

  const matchedModules: GeneratedSketchModule[] = [];
  const usedReqIds = new Set<string>();

  // 1. Domain-specific modules matched strictly against real project requirements (+ title keywords if needed)
  const scopedRules = MODULE_RULES.filter(
    (rule) => rule.domainTags.includes(domKey) || (domKey === "custom" && rule.regex.test(`${project.title} ${candidateReqs.map((r) => r.title).join(" ")}`))
  );

  const projLinks = project.links || [];
  const collectDependencies = (reqs: Requirement[]): string[] => {
    const reqIds = new Set(reqs.map((r) => r.id));
    const depNotes: string[] = [];
    for (const lk of projLinks) {
      if (reqIds.has(lk.source_id) && lk.target_label && !reqIds.has(lk.target_id)) {
        depNotes.push(`Depends on / linked to ${lk.target_label}`);
      } else if (reqIds.has(lk.target_id) && lk.source_label && !reqIds.has(lk.source_id)) {
        depNotes.push(`Impacts ${lk.source_label}`);
      }
    }
    return depNotes.slice(0, 2);
  };

  for (const rule of scopedRules) {
    const hits = candidateReqs.filter((r) => rule.regex.test(`${r.title} ${r.description}`));
    if (hits.length === 0) continue;
    hits.forEach((h) => usedReqIds.add(h.id));
    const hasConfirmed = hits.some((h) => ["confirmed", "client_selected"].includes(h.status));
    const hasOnlyOpenOrMissing = hits.every((h) => ["missing", "ambiguous", "unresolved", "inferred"].includes(h.status));
    matchedModules.push({
      id: rule.id,
      moduleName: rule.moduleName,
      explanation: rule.explanation,
      actor: hits.find((h) => h.stakeholder_role)?.stakeholder_role || rule.actor,
      actions: rule.actions,
      inputs: rule.inputs,
      outputs: rule.outputs,
      visualKind: rule.visualKind,
      linkedReqs: hits.slice(0, 4),
      dependencies: collectDependencies(hits),
      isConfirmed: hasConfirmed,
      isConceptualOnly: hasOnlyOpenOrMissing,
    });
  }

  // 2. For Custom / User-defined projects OR unmatched explicit functional capabilities, build dynamic module cards directly from those requirements!
  const remainingExplicit = candidateReqs.filter(
    (r) => !usedReqIds.has(r.id) && r.source === "client_explicit" && r.requirement_type !== "objective"
  );

  for (const req of remainingExplicit.slice(0, Math.max(0, 6 - matchedModules.length))) {
    const text = `${req.title} ${req.description}`;
    let kind: ModuleVisualKind = "portal_roster";
    if (/\b(form|register|submit|apply|onboard|intake)\b/i.test(text)) kind = "registration_form";
    else if (/\b(dashboard|analytics|summary|chart|metric|monitor)\b/i.test(text)) kind = "dashboard_cards";
    else if (/\b(pay|invoice|bill|cost|price|fee)\b/i.test(text)) kind = "billing_ledger";
    else if (/\b(schedule|calendar|book|slot|date)\b/i.test(text)) kind = "calendar_scheduler";
    else if (/\b(track|map|location|route|dispatch)\b/i.test(text)) kind = "fleet_map";
    else if (/\b(stock|inventory|list|table|catalog)\b/i.test(text)) kind = "inventory_table";

    const cleanName = req.title.replace(/^(Confirmed|Missing Specification|Constraint|Unresolved Decision):\s*/i, "").trim();
    const actor = req.stakeholder_role || "Primary User & Admin";
    const isConf = ["confirmed", "client_selected"].includes(req.status);
    matchedModules.push({
      id: `req-mod-${req.id}`,
      moduleName: cleanName,
      explanation: req.description.slice(0, 140),
      actor,
      actions: ["Create / Input", "Review & Validate", "Save & Track"],
      inputs: [`${actor} submission`, "Domain validation rules"],
      outputs: ["Saved System Record", "Status Confirmation"],
      visualKind: kind,
      linkedReqs: [req],
      dependencies: collectDependencies([req]),
      isConfirmed: isConf,
      isConceptualOnly: !isConf,
    });
  }

  // 3. Also surface explicit Deliverable modules if nothing matched yet (never inventing unrelated domain modules!)
  if (matchedModules.length === 0 && candidateReqs.length > 0) {
    const r0 = candidateReqs[0];
    matchedModules.push({
      id: "conceptual-clarification-needed",
      moduleName: `${project.title} — Core Workflow Concept`,
      explanation:
        "Requirements need a bit more detail to sketch concrete screens. Showing a conceptual workflow placeholder until missing specs are clarified.",
      actor: r0.stakeholder_role || "Target System Users",
      actions: ["Clarify User Roles", "Specify Core Actions", "Confirm Data Outputs"],
      inputs: ["High-level client objective"],
      outputs: ["Refined Feature Modules (Pending Clarification)"],
      visualKind: "conceptual_note",
      linkedReqs: candidateReqs.slice(0, 3),
      dependencies: [],
      isConfirmed: false,
      isConceptualOnly: true,
    });
  }

  // User flow grounded directly in matched modules
  const flowSteps = matchedModules.slice(0, 4).map((m) => `${m.moduleName.split("&")[0].trim()}`);

  return { modules: matchedModules.slice(0, 6), flowSteps };
}

function ModuleWireframeSvg({ mod }: { mod: GeneratedSketchModule }) {
  const shortTitle = mod.moduleName.slice(0, 34);
  const a1 = (mod.actions[0] || "Action 1").slice(0, 16);
  const a2 = (mod.actions[1] || "Action 2").slice(0, 16);
  const in0 = (mod.inputs[0] || "Input").slice(0, 18);
  const out0 = (mod.outputs[0] || "Output").slice(0, 18);

  return (
    <svg
      viewBox="0 0 300 148"
      width="100%"
      height="136"
      role="img"
      aria-label={`${mod.moduleName} wireframe illustration (not final design)`}
      style={{
        borderRadius: 8,
        border: "1px solid var(--border-subtle)",
        background: "var(--bg-page)",
        display: "block",
      }}
    >
      <rect x="0" y="0" width="300" height="20" fill={mod.isConceptualOnly ? "#92400e" : "#5525a8"} />
      <circle cx="12" cy="10" r="3" fill="#eee6ff" />
      <circle cx="22" cy="10" r="3" fill="#079b57" />
      <text x="34" y="13" fontSize="8" fill="#ffffff" fontWeight="bold" fontFamily="sans-serif">
        {shortTitle}
      </text>

      {mod.visualKind === "registration_form" && (
        <g>
          <rect x="14" y="28" width="176" height="108" rx="6" fill="#ffffff" stroke="#d1d5db" />
          <text x="24" y="42" fontSize="7.5" fill="#252044" fontWeight="bold" fontFamily="sans-serif">
            {in0}
          </text>
          <rect x="24" y="48" width="154" height="14" rx="3" fill="#eee6ff" stroke="#dccbff" />
          <rect x="24" y="68" width="154" height="14" rx="3" fill="#eee6ff" stroke="#dccbff" />
          <rect x="24" y="88" width="90" height="14" rx="3" fill="#f9fafb" stroke="#d1d5db" />
          <rect x="24" y="110" width="84" height="18" rx="4" fill="#079b57" />
          <text x="66" y="122" fontSize="7.5" fill="#ffffff" textAnchor="middle" fontFamily="sans-serif">
            {a1}
          </text>
          <rect x="198" y="28" width="88" height="108" rx="6" fill="#eee6ff" stroke="#dccbff" />
          <text x="208" y="44" fontSize="7.5" fill="#5525a8" fontWeight="bold" fontFamily="sans-serif">
            Produces
          </text>
          <text x="208" y="60" fontSize="7.5" fill="#252044" fontFamily="sans-serif">
            {out0}
          </text>
        </g>
      )}

      {mod.visualKind === "calendar_scheduler" && (
        <g>
          <rect x="14" y="28" width="170" height="108" rx="6" fill="#ffffff" stroke="#d1d5db" />
          <rect x="24" y="40" width="44" height="22" rx="4" fill="#5525a8" />
          <rect x="74" y="40" width="44" height="22" rx="4" fill="#eee6ff" stroke="#dccbff" />
          <rect x="124" y="40" width="44" height="22" rx="4" fill="#f3f4f6" />
          <rect x="24" y="70" width="144" height="54" rx="4" fill="#f9fafb" stroke="#e5e7eb" />
          <text x="32" y="86" fontSize="7.5" fill="#252044" fontFamily="sans-serif">
            {in0}
          </text>
          <rect x="192" y="28" width="94" height="108" rx="6" fill="#eee6ff" stroke="#dccbff" />
          <rect x="202" y="106" width="74" height="20" rx="4" fill="#079b57" />
          <text x="239" y="119" fontSize="7.5" fill="#ffffff" textAnchor="middle" fontFamily="sans-serif">
            {a1}
          </text>
          <text x="202" y="46" fontSize="7.5" fill="#252044" fontWeight="bold" fontFamily="sans-serif">
            {out0}
          </text>
        </g>
      )}

      {mod.visualKind === "billing_ledger" && (
        <g>
          <rect x="14" y="28" width="174" height="108" rx="6" fill="#ffffff" stroke="#d1d5db" />
          <text x="24" y="44" fontSize="7.5" fill="#252044" fontWeight="bold" fontFamily="sans-serif">
            Line Items ({in0})
          </text>
          <line x1="24" y1="54" x2="178" y2="54" stroke="#e5e7eb" />
          <line x1="24" y1="74" x2="178" y2="74" stroke="#e5e7eb" />
          <line x1="24" y1="94" x2="178" y2="94" stroke="#e5e7eb" />
          <rect x="24" y="104" width="96" height="20" rx="4" fill="#eee6ff" stroke="#dccbff" />
          <rect x="196" y="28" width="90" height="108" rx="6" fill="#eee6ff" stroke="#5525a8" />
          <rect x="204" y="102" width="74" height="22" rx="4" fill="#079b57" />
          <text x="241" y="116" fontSize="7.5" fill="#ffffff" textAnchor="middle" fontFamily="sans-serif">
            {a1}
          </text>
          <text x="204" y="48" fontSize="7.5" fill="#5525a8" fontWeight="bold" fontFamily="sans-serif">
            {out0}
          </text>
        </g>
      )}

      {(mod.visualKind === "medical_records" || mod.visualKind === "rx_lab_workflow") && (
        <g>
          <rect x="14" y="28" width="84" height="108" rx="6" fill="#eee6ff" stroke="#dccbff" />
          <circle cx="38" cy="52" r="14" fill="#5525a8" opacity="0.2" stroke="#5525a8" />
          <rect x="22" y="76" width="68" height="8" rx="2" fill="#dccbff" />
          <rect x="22" y="92" width="56" height="8" rx="2" fill="#c4b5fd" />
          <rect x="106" y="28" width="180" height="108" rx="6" fill="#ffffff" stroke="#d1d5db" />
          <text x="116" y="44" fontSize="7.5" fill="#252044" fontWeight="bold" fontFamily="sans-serif">
            {in0} → {out0}
          </text>
          <rect x="116" y="54" width="160" height="18" rx="4" fill="#f9fafb" stroke="#e5e7eb" />
          <rect x="116" y="78" width="160" height="18" rx="4" fill="#f9fafb" stroke="#e5e7eb" />
          <rect x="116" y="104" width="78" height="20" rx="4" fill="#079b57" />
          <text x="155" y="117" fontSize="7.5" fill="#ffffff" textAnchor="middle" fontFamily="sans-serif">
            {a1}
          </text>
          <rect x="200" y="104" width="76" height="20" rx="4" fill="#eee6ff" stroke="#5525a8" />
          <text x="238" y="117" fontSize="7.5" fill="#5525a8" textAnchor="middle" fontFamily="sans-serif">
            {a2}
          </text>
        </g>
      )}

      {(mod.visualKind === "fleet_map" || mod.visualKind === "production_wallboard") && (
        <g>
          <rect x="14" y="28" width="272" height="108" rx="6" fill="#ffffff" stroke="#d1d5db" />
          <rect x="24" y="38" width="80" height="36" rx="4" fill="#eee6ff" stroke="#5525a8" />
          <rect x="110" y="38" width="80" height="36" rx="4" fill="#fffbeb" stroke="#b45309" />
          <rect x="196" y="38" width="80" height="36" rx="4" fill="#e7f8ef" stroke="#079b57" />
          <line x1="34" y1="106" x2="266" y2="106" stroke="#5525a8" strokeWidth="2.5" />
          <circle cx="48" cy="106" r="7" fill="#5525a8" />
          <circle cx="150" cy="106" r="7" fill="#079b57" />
          <circle cx="252" cy="106" r="7" fill="#eee6ff" stroke="#5525a8" strokeWidth="2" />
          <text x="24" y="92" fontSize="7.5" fill="#252044" fontFamily="sans-serif">
            {a1} · {out0}
          </text>
        </g>
      )}

      {(mod.visualKind === "dashboard_cards" ||
        mod.visualKind === "inventory_table" ||
        mod.visualKind === "catalog_cart" ||
        mod.visualKind === "portal_roster" ||
        mod.visualKind === "conceptual_note") && (
        <g>
          <rect x="14" y="28" width="84" height="36" rx="5" fill="#eee6ff" stroke="#dccbff" />
          <rect x="106" y="28" width="84" height="36" rx="5" fill="#ffffff" stroke="#d1d5db" />
          <rect x="198" y="28" width="88" height="36" rx="5" fill="#079b57" />
          <text x="242" y="49" fontSize="7.5" fill="#ffffff" textAnchor="middle" fontFamily="sans-serif">
            {a1}
          </text>
          <rect x="14" y="72" width="272" height="64" rx="6" fill="#ffffff" stroke="#d1d5db" />
          <text x="24" y="88" fontSize="7.5" fill="#252044" fontWeight="bold" fontFamily="sans-serif">
            {in0} → {out0}
          </text>
          <line x1="24" y1="98" x2="276" y2="98" stroke="#e5e7eb" />
          <line x1="24" y1="116" x2="276" y2="116" stroke="#e5e7eb" />
        </g>
      )}
    </svg>
  );
}

export function SystemVisualsPanel({ project }: { project: ProjectDetail }) {
  const { t } = useI18n();
  const { technicalView, isDeveloperAuthorized } = useProjectWorkspace();
  const showTechDetails = isDeveloperAuthorized && (technicalView || project.my_role === "developer");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [selectedIdx, setSelectedIdx] = useState<number>(0);
  const [showAllScreens, setShowAllScreens] = useState<boolean>(false);

  // Reset component local selection strictly whenever the active project changes
  useEffect(() => {
    setExpandedId(null);
    setSelectedIdx(0);
    setShowAllScreens(false);
  }, [project.id]);

  const { modules, flowSteps } = useMemo(() => deriveDynamicModules(project), [project]);

  if (modules.length === 0) {
    return null;
  }

  const safeIdx = Math.min(selectedIdx, modules.length - 1);
  const visibleModules = showAllScreens ? modules : [modules[safeIdx]];

  return (
    <section className="card" style={{ marginBottom: 20 }}>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 8,
          marginBottom: 12,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <Eye size={18} style={{ color: "var(--accent)" }} />
          <div>
            <h2 className="card-title" style={{ margin: 0 }}>
              {t("visTitle")} — {project.title}
            </h2>
            <p style={{ margin: "2px 0 0", fontSize: "0.82rem", color: "var(--text-secondary)" }}>
              {project.domain} · Dynamically generated from your project&apos;s extracted requirements ({modules.length} module{modules.length === 1 ? "" : "s"})
            </p>
          </div>
        </div>
        <span className="badge badge-suggested">Proposed Prototype — Not Final Design</span>
      </div>

      {/* Screen Selector (avoid overwhelming user with all module screens at once) */}
      {modules.length > 1 && (
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {modules.map((m, idx) => (
              <button
                key={m.id}
                type="button"
                className={`btn btn-sm ${!showAllScreens && safeIdx === idx ? "btn-primary" : "btn-secondary"}`}
                onClick={() => {
                  setShowAllScreens(false);
                  setSelectedIdx(idx);
                }}
              >
                {idx + 1}. {m.moduleName.split("&")[0].trim()}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => setShowAllScreens((v) => !v)}
          >
            {showAllScreens ? "Focused View (1 Screen)" : `View All (${modules.length})`}
          </button>
        </div>
      )}

      {/* Requirement-derived User Flow */}
      {flowSteps.length > 0 && (
        <div
          role="region"
          aria-label={`Requirement-based flow: ${flowSteps.join(" then ")}`}
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            gap: 8,
            padding: "10px 14px",
            borderRadius: 10,
            background: "var(--accent-soft)",
            border: "1px solid var(--border-subtle)",
            marginBottom: 14,
          }}
        >
          <span style={{ fontSize: "0.78rem", fontWeight: 700, color: "var(--accent)" }}>
            {t("visFlowHeading")}:
          </span>
          {flowSteps.map((st, idx) => (
            <React.Fragment key={`${st}-${idx}`}>
              <span
                style={{
                  padding: "4px 10px",
                  borderRadius: 6,
                  background: "var(--bg-surface)",
                  border: "1px solid var(--border-strong)",
                  fontSize: "0.82rem",
                  fontWeight: 600,
                }}
              >
                {idx + 1}. {st}
              </span>
              {idx < flowSteps.length - 1 && (
                <ArrowRight size={14} style={{ color: "var(--accent)" }} />
              )}
            </React.Fragment>
          ))}
        </div>
      )}

      {/* Dynamic Requirement-Traceable Module Sketches */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: showAllScreens ? "repeat(auto-fit, minmax(290px, 1fr))" : "minmax(0, 1fr)",
          gap: 14,
        }}
      >
        {visibleModules.map((mod) => {
          const isExpanded = expandedId === mod.id;
          return (
            <div
              key={mod.id}
              className="card card-compact"
              style={{
                background: "var(--bg-page)",
                borderLeft: `4px solid ${mod.isConfirmed ? "var(--success)" : "#B45309"}`,
                display: "grid",
                gap: 8,
              }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "flex-start",
                  gap: 8,
                  flexWrap: "wrap",
                }}
              >
                <div>
                  <strong style={{ fontSize: "0.95rem", display: "block" }}>
                    {mod.moduleName}
                  </strong>
                  <span style={{ fontSize: "0.76rem", color: "var(--text-muted)", display: "inline-flex", alignItems: "center", gap: 4 }}>
                    <UserCheck size={12} /> {mod.actor}
                  </span>
                </div>
                <span
                  className={`badge ${
                    mod.isConfirmed
                      ? "badge-confirmed"
                      : mod.isConceptualOnly
                      ? "badge-ambiguous"
                      : "badge-suggested"
                  }`}
                  style={{ fontSize: "0.7rem" }}
                >
                  {mod.isConfirmed
                    ? "Confirmed Scope"
                    : mod.isConceptualOnly
                    ? "Conceptual Illustration"
                    : "Needs Confirmation"}
                </span>
              </div>

              <ModuleWireframeSvg mod={mod} />

              <div style={{ fontSize: "0.82rem", color: "var(--text-secondary)" }}>
                {mod.explanation}
              </div>

              <div style={{ fontSize: "0.78rem", color: "var(--text-muted)" }}>
                <strong>Traceable to:</strong>{" "}
                {mod.linkedReqs
                  .map((r) => (showTechDetails ? `${r.code} (${r.title})` : r.title))
                  .join("; ")}
              </div>

              <button
                type="button"
                className="btn btn-secondary btn-sm"
                style={{ justifySelf: "start" }}
                onClick={() => setExpandedId((prev) => (prev === mod.id ? null : mod.id))}
              >
                {isExpanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                <span>{isExpanded ? "Hide Module Specs" : "Inspect Inputs, Actions & Dependencies"}</span>
              </button>

              {isExpanded && (
                <div
                  style={{
                    padding: "10px 12px",
                    borderRadius: 8,
                    background: "var(--bg-card)",
                    border: "1px solid var(--border-subtle)",
                    fontSize: "0.8rem",
                    display: "grid",
                    gap: 6,
                  }}
                >
                  <div>
                    <Layers size={12} style={{ verticalAlign: "middle", marginRight: 4 }} />
                    <strong>UI Components &amp; Main Actions:</strong> {mod.actions.join(" · ")}
                  </div>
                  <div>
                    <strong>Data Fields:</strong> {mod.inputs.join(", ")} → {mod.outputs.join(", ")}
                  </div>
                  {flowSteps.length > 1 && (
                    <div>
                      <strong>Navigation Flow:</strong> {flowSteps.join(" → ")}
                    </div>
                  )}
                  {mod.dependencies.length > 0 && (
                    <div style={{ color: "var(--accent)" }}>
                      <GitBranch size={12} style={{ verticalAlign: "middle", marginRight: 4 }} />
                      <strong>Dependencies:</strong> {mod.dependencies.join(" | ")}
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
