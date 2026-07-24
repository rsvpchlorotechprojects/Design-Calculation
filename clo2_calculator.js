/* ClO2 System Calculator — engine + UI.
   Field ids match the symbols in "ClO2_Input_Output_Formula_Map.pdf"
   (I_E5, T_E211, ...) so any value here can be cross-checked against
   that document's Cell/Symbol columns directly. */

/* ---------------------------------------------------------------------
   INPUT DATA — grouped exactly as the PDF's Input sheet / Technical
   Input sheet sections. Each field: [id, label, unit, default, type]
   type: "num" | "text" | "select"; select fields carry options as 6th el.
--------------------------------------------------------------------- */

function F(id, label, unit, value, type, opts) {
  return { id, label, unit: unit || "", value, type: type || "num", opts };
}

const INPUT_GROUPS = [
  {
    group: "System Inputs",
    sections: [
      {
        title: "System Basis",
        fields: [
          F("I_E5", "Water Treated", "m3/hr", 44000),
          F("I_E6", "Chlorine Demand", "ppm", 1),
          F("I_E7", "Residual Chlorine", "ppm", 0.5),
          F("I_E8", "System Capacity (If Client Said)", "Kg/hr", 166),
          F("I_E9", "Operating time", "hrs", 24),
          F("I_E10", "Sodium Chlorite (NaClO2) Concentration", "%", 25),
          F("I_E11", "Hydrochloric Acid (HCl) Concentration", "%", 33),
          F("I_E12", "Excess Factor", "", 3.7),
        ],
      },
      {
        title: "NaClO2 Bulk Storage Tank",
        fields: [
          F("I_E14", "Storage Days", "Days", 15),
          F("I_E15", "No.of Tanks", "Tanks", 15),
          F("I_E16", "Single Tank Volume Known", "KL", 50),
        ],
      },
      {
        title: "HCl Bulk Storage Tank",
        fields: [
          F("I_E18", "Storage Days", "Days", 15),
          F("I_E19", "No.of Tanks", "Tanks", 15),
          F("I_E20", "Single Tank Volume Known", "KL", 50),
        ],
      },
      {
        title: "Unloading Pump > NaClO2",
        fields: [
          F("I_E23", "Filling Time", "hr", 3),
          F("I_E24", "Pump Capacity Known", "m3/hr", 3),
          F("I_E25", "Length of pipe from lorry to Unloading Pump", "m", 2),
          F("I_E26", "Length of pipe from Pump to Bulk storage Tank", "m", 6),
        ],
      },
      {
        title: "Unloading Pump > HCl",
        fields: [
          F("I_E28", "Filling Time", "hr", 3),
          F("I_E29", "Pump Capacity Known", "m3/hr", 3),
          F("I_E30", "Length of pipe from lorry to Unloading Pump", "m", 2),
          F("I_E31", "Length of pipe from Pump to Bulk storage Tank", "m", 6),
        ],
      },
      {
        title: "Measuring Tank > NaClO2",
        fields: [
          F("I_E35", "Tank Type", "", "CYLINDRICAL TANK", "select", ["CYLINDRICAL TANK", "RECTANGULAR TANK"]),
          F("I_E36", "Autonomy hours", "hrs/day", 24),
        ],
      },
      {
        title: "Measuring Tank > HCl",
        fields: [
          F("I_E38", "Tank Type", "", "CYLINDRICAL TANK", "select", ["CYLINDRICAL TANK", "RECTANGULAR TANK"]),
          F("I_E39", "Autonomy hours", "hrs/day", 24),
        ],
      },
      {
        title: "Transfer Pump > NaClO2",
        fields: [
          F("I_E43", "Filling Time", "min", 120),
          F("I_E44", "Pump Capacity Known", "m3/hr", 3),
          F("I_E45", "Length of pipe from Storage tank to Pump", "m", 2),
          F("I_E46", "Length of pipe from Pump to Measuring Tank", "m", 6),
        ],
      },
      {
        title: "Transfer Pump > HCl",
        fields: [
          F("I_E48", "Filling Time", "min", 120),
          F("I_E49", "Pump Capacity Known", "m3/hr", 3),
          F("I_E50", "Length of pipe from Storage tank to Unloading Pump", "m", 2),
          F("I_E51", "Length of pipe from Pump to Measuring Tank", "m", 6),
        ],
      },
      {
        title: "Dosing Pump > NaClO2",
        fields: [F("I_E55", "Length of pipe from measuring to Dosing pump", "m", 20)],
      },
      {
        title: "Dosing Pump > HCl",
        fields: [F("I_E57", "Length of pipe from measuring to Dosing pump", "m", 20)],
      },
      {
        title: "Motive Water",
        fields: [
          F("I_E60", "Water Available Pressure (Client)", "Bar", 3),
          F("I_E61", "Static Head", "m", 3),
          F("I_E62", "Length of pipe from water inlet to reactor", "m", 8),
        ],
      },
      {
        title: "Reactor Outlet to Dosing Point",
        fields: [
          F("I_E65", "Ambient temperature (Max)", "°C", 30),
          F("I_E66", "Distance from reactor to dosing point", "m", 20),
          F("I_E67", "Static Head", "m", 3),
          F("I_E68", "Dosing point type", "", "Sump", "select", ["Sump", "Open Tank", "Pipeline"]),
          F("I_E70", "Sump Depth", "m", 5),
          F("I_E72", "Pipeline operating pressure", "Bar", 3),
          F("I_E75", "Tank Depth", "m", 3),
          F("I_E76", "Reactor MOC", "", "FRP", "select", ["FRP", "MS + FRP LINING", "MS + PTFE LINING"]),
        ],
      },
    ],
  },
];

/* Minor-loss fitting K-factors, from the PDF's SUM(k1*E1, k2*E2 ...) terms.
   Order/labels follow each Minor Loss block's B-column fitting names. */
const FITTING_K = {
  DV_OPEN: 3,
  CV_SWING: 3,
  YS_CLEAN: 2,
  CC_PVDF: 1.5,
  PRV_OPEN: 5,
  PD_STANDARD: 2,
  FM_ROTA: 3,
};
const FITTING_NAMES = {
  DV_OPEN: "Diaphragm Valve",
  CV_SWING: "Check Valve",
  YS_CLEAN: "Y Strainer",
  CC_PVDF: "Calibration Column",
  PRV_OPEN: "Pressure Relief Valve",
  PD_STANDARD: "Pulsation Dampener",
  FM_ROTA: "Flow Meter",
};

function minorLossFields(prefix, entries) {
  const counts = {};
  return entries.map(([type, value]) => {
    counts[type] = (counts[type] || 0) + 1;
    const id = `${prefix}_${type}_${counts[type]}`;
    return F(id, `${FITTING_NAMES[type]} ${counts[type] > 1 ? counts[type] : ""}`.trim(), "Nos", value);
  });
}

function minorLossSum(prefix, entries) {
  const counts = {};
  let sum = 0;
  entries.forEach(([type]) => {
    counts[type] = (counts[type] || 0) + 1;
    const id = `${prefix}_${type}_${counts[type]}`;
    sum += FITTING_K[type] * getNum(id);
  });
  return sum;
}

/* Technical Input sheet — grouped by equipment (matches PDF headings). */
const TECH_GROUPS = [
  {
    group: "Bulk Storage Tanks",
    sections: [
      {
        title: "NaClO2 Bulk Storage Tank — Technical Parameters",
        blocks: [
          { sub: "Volume / Cylindrical Tank", fields: [F("T_E7", "Safety factor", "%", 10)] },
          { sub: "Dimensions", fields: [F("T_E9", "H/D Ratio", "", 1.7), F("T_E10", "Freeboard", "%", 12)] },
          { sub: "Thickness", fields: [F("T_E13", "Safety Factor", "", 2)] },
          {
            sub: "Thickness > PP Layer",
            fields: [
              F("T_E15", "Allowable Stress - PP", "Mpa", 8),
              F("T_E16", "PP Joint Efficiency", "", 0.8),
              F("T_E17", "PP Corrosion Allowance", "mm", 0),
            ],
          },
          {
            sub: "Thickness > FRP Layer",
            fields: [
              F("T_E19", "Allowable Stress - FRP (Vinyl Ester)", "MPa", 13),
              F("T_E20", "FRP Joint Efficiency", "", 0.85),
              F("T_E21", "FRP Corrosion Allowance", "mm", 0),
            ],
          },
          { sub: "Nozzle Details", fields: [F("T_E23", "Level Sensor", "NB", 80)] },
        ],
      },
      {
        title: "HCl Bulk Storage Tank — Technical Parameters",
        blocks: [
          { sub: "Volume / Cylindrical Tank", fields: [F("T_E26", "Safety factor", "%", 10)] },
          { sub: "Dimensions", fields: [F("T_E28", "H/D Ratio", "", 1.7), F("T_E29", "Freeboard", "%", 12)] },
          { sub: "Thickness", fields: [F("T_E32", "Safety Factor", "", 2)] },
          {
            sub: "Thickness > PP Layer",
            fields: [
              F("T_E34", "Allowable Stress - PP", "Mpa", 8),
              F("T_E35", "PP Joint Efficiency", "", 0.8),
              F("T_E36", "PP Corrosion Allowance", "mm", 0),
            ],
          },
          {
            sub: "Thickness > FRP Layer",
            fields: [
              F("T_E38", "Allowable Stress - FRP (Vinyl Ester)", "MPa", 13),
              F("T_E39", "FRP Joint Efficiency", "", 0.85),
              F("T_E40", "FRP Corrosion Allowance", "mm", 0),
            ],
          },
          { sub: "Nozzle Details", fields: [F("T_E42", "Level Sensor", "NB", 80)] },
        ],
      },
    ],
  },
  {
    group: "Unloading Pump",
    sections: [
      {
        title: "Unloading Pump — NaClO2",
        blocks: [
          {
            sub: "Suction Side",
            fields: [
              F("T_E46", "Velocity", "m/s", 0.6),
              F("T_E47", "Minimum liquid level in storage tank", "m", 0.5),
              F("T_E48", "Pump suction centerline from floor level", "m", 0.1),
            ],
          },
          {
            sub: "Suction Side > Minor Loss",
            fields: [
              ...minorLossFields("UPN_S", [["DV_OPEN", 1], ["DV_OPEN", 1], ["CV_SWING", 1], ["CV_SWING", 1], ["YS_CLEAN", 1], ["DV_OPEN", 0], ["PRV_OPEN", 0], ["PD_STANDARD", 0], ["FM_ROTA", 0]]),
              F("T_E60", "NPSH Required", "m", 2.5),
            ],
          },
          { sub: "Discharge Side", fields: [F("T_E62", "Velocity", "m/s", 1)] },
          {
            sub: "Discharge Side > Minor Loss",
            fields: minorLossFields("UPN_D", [["DV_OPEN", 1], ["DV_OPEN", 1], ["CV_SWING", 1], ["CV_SWING", 1], ["YS_CLEAN", 1], ["CC_PVDF", 0], ["PRV_OPEN", 0], ["PD_STANDARD", 0], ["FM_ROTA", 0]]),
          },
          { sub: "Required Pump Discharge Head", fields: [F("T_E75", "Design Margin", "%", 30)] },
        ],
      },
      {
        title: "Unloading Pump — HCl",
        blocks: [
          {
            sub: "Suction Side",
            fields: [
              F("T_E78", "Velocity", "m/s", 0.6),
              F("T_E79", "Minimum liquid level in storage tank", "m", 0.5),
              F("T_E80", "Pump suction centerline from floor level", "m", 0.1),
            ],
          },
          {
            sub: "Suction Side > Minor Loss",
            fields: [
              ...minorLossFields("UPH_S", [["DV_OPEN", 1], ["DV_OPEN", 1], ["CV_SWING", 1], ["CV_SWING", 1], ["YS_CLEAN", 1], ["DV_OPEN", 0], ["PRV_OPEN", 0], ["PD_STANDARD", 0], ["FM_ROTA", 0]]),
              F("T_E92", "NPSH Required", "m", 2.5),
            ],
          },
          { sub: "Discharge Side", fields: [F("T_E94", "Velocity", "m/s", 1)] },
          {
            sub: "Discharge Side > Minor Loss",
            fields: minorLossFields("UPH_D", [["DV_OPEN", 1], ["DV_OPEN", 1], ["CV_SWING", 1], ["CV_SWING", 1], ["YS_CLEAN", 1], ["CC_PVDF", 0], ["PRV_OPEN", 0], ["PD_STANDARD", 0], ["FM_ROTA", 0]]),
          },
          { sub: "Required Pump Discharge Head", fields: [F("T_E107", "Design Margin", "%", 30)] },
        ],
      },
    ],
  },
  {
    group: "Transfer Pump",
    sections: [
      {
        title: "Transfer Pump — NaClO2",
        blocks: [
          {
            sub: "Suction Side",
            fields: [
              F("T_E211", "Velocity", "m/s", 0.6),
              F("T_E212", "Minimum liquid level in storage tank", "m", 0.5),
              F("T_E213", "Pump suction centerline from floor level", "m", 0.1),
            ],
          },
          {
            sub: "Suction Side > Minor Loss",
            fields: [
              ...minorLossFields("TPN_S", [["DV_OPEN", 1], ["DV_OPEN", 1], ["CV_SWING", 1], ["CV_SWING", 1], ["YS_CLEAN", 1], ["DV_OPEN", 0], ["PRV_OPEN", 0], ["PD_STANDARD", 0], ["FM_ROTA", 0]]),
              F("T_E225", "NPSH Required", "m", 2.5),
            ],
          },
          { sub: "Discharge Side", fields: [F("T_E227", "Velocity", "m/s", 1)] },
          {
            sub: "Discharge Side > Minor Loss",
            fields: minorLossFields("TPN_D", [["DV_OPEN", 1], ["DV_OPEN", 1], ["CV_SWING", 1], ["CV_SWING", 1], ["YS_CLEAN", 0], ["CC_PVDF", 0], ["PRV_OPEN", 0], ["PD_STANDARD", 0], ["FM_ROTA", 0]]),
          },
          { sub: "Required Pump Discharge Head", fields: [F("T_E240", "Design Margin", "%", 30)] },
        ],
      },
      {
        title: "Transfer Pump — HCl",
        blocks: [
          {
            sub: "Suction Side",
            fields: [
              F("T_E243", "Velocity", "m/s", 0.6),
              F("T_E244", "Minimum liquid level in storage tank", "m", 0.5),
              F("T_E245", "Pump suction centerline from floor level", "m", 0.1),
            ],
          },
          {
            sub: "Suction Side > Minor Loss",
            fields: [
              ...minorLossFields("TPH_S", [["DV_OPEN", 1], ["DV_OPEN", 1], ["CV_SWING", 1], ["CV_SWING", 1], ["YS_CLEAN", 1], ["DV_OPEN", 0], ["PRV_OPEN", 0], ["PD_STANDARD", 0], ["FM_ROTA", 0]]),
              F("T_E257", "NPSH Required", "m", 2.5),
            ],
          },
          { sub: "Discharge Side", fields: [F("T_E259", "Velocity", "m/s", 1)] },
          {
            sub: "Discharge Side > Minor Loss",
            fields: minorLossFields("TPH_D", [["DV_OPEN", 1], ["DV_OPEN", 1], ["CV_SWING", 1], ["CV_SWING", 1], ["YS_CLEAN", 0], ["CC_PVDF", 0], ["PRV_OPEN", 0], ["PD_STANDARD", 0], ["FM_ROTA", 0]]),
          },
          { sub: "Required Pump Discharge Head", fields: [F("T_E272", "Design Margin", "%", 30)] },
        ],
      },
    ],
  },
  {
    group: "Measuring Tank",
    sections: [
      {
        title: "Measuring Tank — NaClO2",
        blocks: [
          { sub: "Cylindrical Tank / Volume", fields: [F("T_E113", "Safety factor", "%", 10)] },
          { sub: "Cylindrical Tank / Dimensions", fields: [F("T_E115", "H/D Ratio", "", 1.7), F("T_E116", "Freeboard", "%", 12)] },
          { sub: "Cylindrical Tank / Thickness", fields: [F("T_E119", "Safety Factor", "", 2)] },
          {
            sub: "Cylindrical Tank / Thickness > PP Layer",
            fields: [F("T_E121", "Allowable Stress - PP", "Mpa", 8), F("T_E122", "PP Joint Efficiency", "", 0.8), F("T_E123", "PP Corrosion Allowance", "mm", 0)],
          },
          {
            sub: "Cylindrical Tank / Thickness > FRP Layer",
            fields: [F("T_E125", "Allowable Stress - FRP (Vinyl Ester)", "MPa", 13), F("T_E126", "FRP Joint Efficiency", "", 0.85), F("T_E127", "FRP Corrosion Allowance", "mm", 0)],
          },
          { sub: "Cylindrical Tank / Nozzle Details", fields: [F("T_E129", "Level Sensor", "NB", 80), F("T_E130", "Level Gauge Top", "NB", 40), F("T_E131", "Level Gauge Bottom", "NB", 40)] },
          { sub: "Rectangular Tank / Dimensions", fields: [F("T_E134", "Liquid Height Selection", "m", 1.7), F("T_E135", "FreeBoard", "%", 12), F("T_E136", "Rectangular L/B Ratio (1.2 to 1.5)", "", 1.33)] },
          { sub: "Rectangular Tank / Thickness", fields: [F("T_E139", "Safety Factor", "", 2)] },
          {
            sub: "Rectangular Tank / Thickness > PP Layer",
            fields: [F("T_E141", "Allowable Stress - PP at 40°C", "Mpa", 8), F("T_E142", "Safety Factor for PP", "", 3)],
          },
          {
            sub: "Rectangular Tank / Thickness > FRP Layer",
            fields: [F("T_E144", "Allowable Stress - FRP (Vinyl Ester)", "Mpa", 13), F("T_E145", "Safety Factor for FRP", "", 2.5), F("T_E146", "Bottom Factor", "", 1.2)],
          },
          { sub: "Rectangular Tank / Nozzle Details", fields: [F("T_E148", "Level Sensor", "NB", 80), F("T_E149", "Level Gauge Top", "NB", 40), F("T_E150", "Level Gauge Bottom", "NB", 40)] },
        ],
      },
      {
        title: "Measuring Tank — HCl",
        blocks: [
          { sub: "Cylindrical Tank / Volume", fields: [F("T_E153", "Safety factor", "%", 10)] },
          { sub: "Cylindrical Tank / Dimensions", fields: [F("T_E156", "H/D Ratio", "", 1.7), F("T_E157", "Freeboard", "%", 12)] },
          {
            sub: "Cylindrical Tank / Thickness > PP Layer",
            fields: [F("T_E162", "Allowable Stress - PP", "Mpa", 8), F("T_E163", "PP Joint Efficiency", "", 0.8), F("T_E164", "PP Corrosion Allowance", "mm", 0)],
          },
          {
            sub: "Cylindrical Tank / Thickness > FRP Layer",
            fields: [F("T_E166", "Allowable Stress - FRP (Vinyl Ester)", "MPa", 13), F("T_E167", "FRP Joint Efficiency", "", 0.85), F("T_E168", "FRP Corrosion Allowance", "mm", 0)],
          },
          { sub: "Cylindrical Tank / Nozzle Details", fields: [F("T_E170", "Level Sensor", "NB", 80), F("T_E171", "Level Gauge Top", "NB", 40), F("T_E172", "Level Gauge Bottom", "NB", 40)] },
          { sub: "Rectangular Tank / Dimensions", fields: [F("T_E175", "Liquid Height Selection", "m", 1.7), F("T_E176", "FreeBoard", "%", 12), F("T_E177", "Rectangular L/B Ratio (1.2 to 1.5)", "", 1.33)] },
          {
            sub: "Rectangular Tank / Thickness > PP Layer",
            fields: [F("T_E182", "Allowable Stress - PP at 40°C", "Mpa", 8), F("T_E183", "Safety Factor for PP", "", 3)],
          },
          {
            sub: "Rectangular Tank / Thickness > FRP Layer",
            fields: [F("T_E185", "Allowable Stress - FRP (Vinyl Ester)", "Mpa", 13), F("T_E186", "Safety Factor for FRP", "", 2.5), F("T_E187", "Bottom Factor", "", 1.2)],
          },
          { sub: "Rectangular Tank / Nozzle Details", fields: [F("T_E189", "Level Sensor", "NB", 80), F("T_E190", "Level Gauge Top", "NB", 40), F("T_E191", "Level Gauge Bottom", "NB", 40)] },
        ],
      },
      {
        title: "Fume Absorber — HCl Bulk Storage Tank",
        blocks: [
          {
            sub: "Sizing",
            fields: [
              F("T_E194", "Breathing Allowance", "%", 25),
              F("T_E195", "Vent Velocity", "m/s", 3),
              F("T_E196", "Gas Velocity in absorber", "m/s", 1),
              F("T_E197", "H/D", "", 4),
              F("T_E198", "L/G", "L/m3", 10),
              F("T_E199", "Safety Factor", "", 2),
            ],
          },
        ],
      },
      {
        title: "Fume Absorber — HCl Measuring Tank",
        blocks: [
          {
            sub: "Sizing",
            fields: [
              F("T_E201", "Breathing Allowance", "%", 25),
              F("T_E202", "Vent Velocity", "m/s", 3),
              F("T_E203", "Gas Velocity in absorber", "m/s", 1),
              F("T_E204", "H/D", "", 4),
              F("T_E205", "L/G", "L/m3", 10),
              F("T_E206", "Safety Factor", "", 2),
            ],
          },
        ],
      },
    ],
  },
  {
    group: "Dosing Pump / Motive Water / Booster Pump",
    sections: [
      {
        title: "Dosing Pump — NaClO2",
        blocks: [
          {
            sub: "Suction Side",
            fields: [
              F("T_E277", "Velocity", "m/s", 0.3),
              F("T_E278", "Tank Outlet Nozzle from floor level", "m", 0.8),
              F("T_E279", "Pump Suction Centerline from floor level", "m", 0.5),
            ],
          },
          {
            sub: "Suction Side > Minor Loss",
            fields: [
              ...minorLossFields("DPN_S", [["DV_OPEN", 1], ["DV_OPEN", 1], ["CV_SWING", 1], ["CV_SWING", 1], ["YS_CLEAN", 1], ["CC_PVDF", 1], ["PRV_OPEN", 0], ["PD_STANDARD", 0], ["FM_ROTA", 0]]),
              F("T_E291", "NPSH Required", "m", 2.5),
            ],
          },
          {
            sub: "Discharge Side",
            fields: [F("T_E293", "Velocity", "m/s", 0.5), F("T_E294", "Static Height to Reactor Inlet", "m", 2), F("T_E295", "Length of pipe", "", 25)],
          },
          {
            sub: "Discharge Side > Minor Loss",
            fields: [
              ...minorLossFields("DPN_D", [["DV_OPEN", 1], ["DV_OPEN", 1], ["CV_SWING", 1], ["CV_SWING", 0], ["YS_CLEAN", 0], ["CC_PVDF", 0], ["PRV_OPEN", 1], ["PD_STANDARD", 1], ["FM_ROTA", 1]]),
              F("T_E307", "Design Margin", "%", 15),
            ],
          },
        ],
      },
      {
        title: "Dosing Pump — HCl",
        blocks: [
          {
            sub: "Suction Side",
            fields: [
              F("T_E310", "Velocity", "m/s", 0.3),
              F("T_E311", "Tank Outlet Nozzle from floor level", "m", 0.8),
              F("T_E312", "Pump Suction Centerline from floor level", "m", 0.5),
            ],
          },
          {
            sub: "Discharge Side",
            fields: [F("T_E326", "Velocity", "m/s", 0.5), F("T_E327", "Static Height to Reactor Inlet", "m", 2), F("T_E328", "Length of pipe", "", 25)],
          },
        ],
      },
      {
        title: "Motive Water — Technical Parameters",
        blocks: [
          { sub: "Sizing", fields: [F("T_E343", "Target concentration", "ppm", 1000), F("T_E344", "Water Density", "Kg/l", 1), F("T_E345", "Velocity", "m/s", 1.5)] },
          {
            sub: "Minor Loss",
            fields: [
              F("MW_DV_1", "Diaphragm Valve 1", "Nos", 3),
              F("MW_DV_2", "Diaphragm Valve 2", "Nos", 2),
              F("MW_CV_1", "Check Valve 1", "Nos", 3),
              F("MW_CV_2", "Check Valve 2", "Nos", 3),
              F("MW_YS", "Y Strainer", "Nos", 1),
              F("MW_FM", "Flow Meter", "Nos", 1),
              F("T_E357", "Design Margin", "%", 10),
            ],
          },
        ],
      },
      {
        title: "Booster Pump",
        blocks: [
          { sub: "Suction Side", fields: [F("T_E362", "Velocity", "m/s", 1.5), F("T_E363", "Static Head", "m", 0.5), F("T_E364", "Length of pipe", "m", 4)] },
          {
            sub: "Suction Side > Minor Loss",
            fields: [
              ...minorLossFields("BP_S", [["DV_OPEN", 1], ["DV_OPEN", 1], ["CV_SWING", 1], ["CV_SWING", 1], ["YS_CLEAN", 0], ["CC_PVDF", 0], ["PRV_OPEN", 0], ["PD_STANDARD", 0], ["FM_ROTA", 0]]),
              F("T_E376", "NPSH Required", "m", 2.5),
            ],
          },
          { sub: "Discharge Side", fields: [F("T_E379", "Length of pipe", "m", 10)] },
          {
            sub: "Discharge Side > Minor Loss",
            fields: minorLossFields("BP_D", [["DV_OPEN", 1], ["DV_OPEN", 1], ["CV_SWING", 1], ["CV_SWING", 1], ["YS_CLEAN", 0], ["CC_PVDF", 0], ["PRV_OPEN", 0], ["PD_STANDARD", 0], ["FM_ROTA", 0]]),
          },
        ],
      },
    ],
  },
  {
    group: "Reactor",
    sections: [
      {
        title: "Reactor — Technical Parameters",
        blocks: [
          { sub: "Sizing", fields: [F("T_E393", "Reactor Discharge Line Velocity", "m/s", 1.5), F("T_E394", "Residence time", "Sec", 30), F("T_E395", "Operational margin", "%", 10)] },
          {
            sub: "Diameter & Liquid Height",
            fields: [F("T_E397", "H/D", "", 2), F("T_E398", "Free board", "%", 10), F("T_E399", "Design Pressure Margin", "%", 15), F("T_E401", "Temperature Margin", "°C", 5), F("T_E402", "Hydrotest Pressure Margin", "", 1.2)],
          },
          {
            sub: "Option 1: Fully FRP Reactor (Vinyl Ester)",
            fields: [
              F("T_E406", "Allowable stress (S) for FRP @ 65°C", "Mpa", 13),
              F("T_E407", "Joint efficiency", "", 0.85),
              F("T_E408", "Corrosion allowance (CA)", "mm", 0),
              F("T_E409", "Minimum practical thickness", "mm", 6),
            ],
          },
          {
            sub: "Option 2: MS + FRP Lining",
            fields: [
              F("T_E414", "Allowable stress (S) for SA 516 Gr.70", "Mpa", 138),
              F("T_E415", "Joint efficiency", "", 0.85),
              F("T_E416", "Corrosion allowance (CA)", "mm", 3),
              F("T_E417", "Minimum MS thickness", "mm", 5),
              F("T_E418", "FRP lining thickness", "mm", 3),
            ],
          },
          {
            sub: "Option 3: MS + PTFE Lining",
            fields: [
              F("T_E420", "Allowable stress (S) for SA 516 Gr.70", "Mpa", 138),
              F("T_E421", "Joint efficiency", "", 0.85),
              F("T_E422", "Corrosion allowance (CA)", "mm", 3),
              F("T_E423", "Minimum MS thickness", "mm", 5),
              F("T_E424", "PTFE lining thickness", "mm", 3),
            ],
          },
          {
            sub: "Option 3 > Reactor Pressure Drop",
            fields: [
              F("T_E427", "Viscosity (water @ 30°C)", "Pa.s", 0.001),
              F("T_E430", "Inlet nozzle loss", "Bar", 0.1),
              F("T_E431", "Distribution manifold", "Bar", 0.2),
              F("T_E432", "Outlet nozzle loss", "Bar", 0),
            ],
          },
          {
            sub: "Reactor Outlet Line loss > Minor Loss",
            fields: minorLossFields("RX_D", [["DV_OPEN", 1], ["DV_OPEN", 1], ["CV_SWING", 1], ["CV_SWING", 1], ["YS_CLEAN", 0], ["CC_PVDF", 0], ["PRV_OPEN", 0], ["PD_STANDARD", 0], ["FM_ROTA", 0]]),
          },
        ],
      },
    ],
  },
];

/* ---------------------------------------------------------------------
   HELPER FUNCTIONS — SG lookups, standard pipe tables, hydraulics.
   The PDF's internal pipe lookup table itself isn't included in the
   source document, only its outputs, so this table is standard ANSI
   B36.10 Schedule 80 EXCEPT at 2", 5" and 12" — those three sizes are
   set to the PDF's own worked-example values (49.3 / 120.7 / 288.9mm)
   since the doc's worked "Value now" columns give them directly and
   they differ slightly from published Sch80 dimensions. Sizes without
   a worked example in the doc (6, 8, 10, 14"+...) use standard values.
--------------------------------------------------------------------- */

const SG_NACLO2_TABLE = { 7.5: 1.08, 10: 1.1, 15: 1.15, 20: 1.2, 25: 1.25, 30: 1.31, 31: 1.32, 35: 1.37, 40: 1.42 };
const SG_HCL_TABLE = { 5: 1.02, 10: 1.05, 15: 1.07, 20: 1.1, 25: 1.13, 30: 1.15, 31: 1.15, 32: 1.16, 33: 1.16, 35: 1.18, 37: 1.19 };
function SG_NACLO2(c) { return SG_NACLO2_TABLE[c] !== undefined ? SG_NACLO2_TABLE[c] : interpTable(SG_NACLO2_TABLE, c); }
function SG_HCL(c) { return SG_HCL_TABLE[c] !== undefined ? SG_HCL_TABLE[c] : interpTable(SG_HCL_TABLE, c); }
function interpTable(table, x) {
  const keys = Object.keys(table).map(Number).sort((a, b) => a - b);
  if (x <= keys[0]) return table[keys[0]];
  if (x >= keys[keys.length - 1]) return table[keys[keys.length - 1]];
  for (let i = 0; i < keys.length - 1; i++) {
    if (x >= keys[i] && x <= keys[i + 1]) {
      const t = (x - keys[i]) / (keys[i + 1] - keys[i]);
      return table[keys[i]] + t * (table[keys[i + 1]] - table[keys[i]]);
    }
  }
  return table[keys[keys.length - 1]];
}

/* [inches, NB mm, OD mm, Sch80 ID mm] */
const PIPE_TABLE = [
  [0.5, 15, 21.3, 13.8],
  [0.75, 20, 26.7, 18.9],
  [1, 25, 33.4, 24.3],
  [1.25, 32, 42.2, 32.5],
  [1.5, 40, 48.3, 38.1],
  [2, 50, 60.3, 49.3],
  [2.5, 65, 73, 59],
  [3, 80, 88.9, 73.7],
  [4, 100, 114.3, 97.2],
  [5, 125, 141.3, 120.7],
  [6, 150, 168.3, 146.4],
  [8, 200, 219.1, 193.7],
  [10, 250, 273, 242.8],
  [12, 300, 323.8, 288.9],
  [14, 350, 355.6, 315.9],
  [16, 400, 406.4, 361.9],
  [18, 450, 457.2, 407.9],
  [20, 500, 508, 454],
  [24, 600, 610, 546],
];
function PIPE_INCH(d) {
  if (d < 15) return 0.5;
  for (const row of PIPE_TABLE) if (row[1] >= d) return row[0];
  return PIPE_TABLE[PIPE_TABLE.length - 1][0];
}
function rowForInch(inch) {
  return PIPE_TABLE.find((r) => Math.abs(r[0] - inch) < 1e-6) || PIPE_TABLE[PIPE_TABLE.length - 1];
}
function NB_MM(inch) { return rowForInch(inch)[1]; }
function OD_MM(inch) { return rowForInch(inch)[2]; }
function ID_SCH80_MM(inch) { return rowForInch(inch)[3]; }
function NEXT_NB_ABOVE(nb) {
  for (const row of PIPE_TABLE) if (row[1] > nb) return row[1];
  return "Above 600";
}
function CEILING(x, s) { return Math.ceil(x / s) * s; }
function ROUNDUP(x, n) { const f = Math.pow(10, n); return Math.ceil(x * f - 1e-9) / f; }
function frictionFactor(re) {
  if (re < 2100) return 64 / re;
  return 0.25 / Math.pow(Math.log10(5.74 / Math.pow(re, 0.9)), 2);
}

/* ---------------------------------------------------------------------
   INPUT ACCESS
--------------------------------------------------------------------- */
function getNum(id) {
  const el = document.getElementById(id);
  if (!el) return 0;
  const v = parseFloat(el.value);
  return isNaN(v) ? 0 : v;
}
function getText(id) {
  const el = document.getElementById(id);
  return el ? el.value : "";
}

/* ---------------------------------------------------------------------
   ACCORDION RENDERING (inputs)
--------------------------------------------------------------------- */
function fieldHtml(f) {
  if (f.type === "select") {
    const opts = (f.opts || [])
      .map((o) => `<option value="${o}"${o === f.value ? " selected" : ""}>${o}</option>`)
      .join("");
    return `<div class="input-group"><label>${f.label}${f.unit ? ` (${f.unit})` : ""}</label><select id="${f.id}">${opts}</select></div>`;
  }
  return `<div class="input-group"><label>${f.label}${f.unit ? ` (${f.unit})` : ""}</label><input type="number" id="${f.id}" step="any" value="${f.value}"></div>`;
}

function sectionHtml(section, keyPrefix) {
  const id = `sec_${keyPrefix}`;
  let body = "";
  if (section.fields) {
    body = `<div class="input-grid">${section.fields.map(fieldHtml).join("")}</div>`;
  } else if (section.blocks) {
    body = section.blocks
      .map(
        (block) =>
          `<div class="subheader">${block.sub}</div><div class="input-grid">${block.fields.map(fieldHtml).join("")}</div>`,
      )
      .join("");
  }
  const count = countFields(section);
  return `
    <div class="section" id="${id}">
      <h3 class="section-title" onclick="toggleSection(this)"><span class="chevron">&#9662;</span> <span class="section-title-text">${section.title}</span><span class="count">${count} field${count === 1 ? "" : "s"}</span></h3>
      <div class="section-body">${body}</div>
    </div>`;
}
function countFields(section) {
  if (section.fields) return section.fields.length;
  if (section.blocks) return section.blocks.reduce((n, b) => n + b.fields.length, 0);
  return 0;
}

function renderInputs() {
  const container = document.getElementById("inputSections");
  let html = "";
  [...INPUT_GROUPS, ...TECH_GROUPS].forEach((g, gi) => {
    html += `<div class="group-label">${g.group}</div>`;
    g.sections.forEach((s, si) => {
      html += sectionHtml(s, `${gi}_${si}`);
    });
  });
  container.innerHTML = html;
}

function toggleSection(titleEl) {
  titleEl.parentElement.classList.toggle("collapsed");
}
function setAllSections(containerId, collapsed) {
  document.querySelectorAll(`#${containerId} .section`).forEach((s) => {
    s.classList.toggle("collapsed", collapsed);
  });
}

function resetForm() {
  document.getElementById("results").classList.remove("show");
  document.getElementById("errorContainer").innerHTML = "";
  renderInputs();
}

/* ---------------------------------------------------------------------
   CALCULATION ENGINE
   Mirrors the PDF's Calculation-sheet derivation, group by group, in
   the same order as the PDF's "Outputs" section. Every card's label
   matches the PDF's Output name so it can be checked line-by-line
   against "ClO2_Input_Output_Formula_Map.pdf".
--------------------------------------------------------------------- */
const G = 19.62; // 2 * 9.81, used throughout for V^2/2g head terms

function npshAvail(atmHead, diff, friction, kLoss, duplicateDiff) {
  const inner = duplicateDiff ? diff + friction + kLoss : friction + kLoss;
  return atmHead + diff - 0.2 - (friction + inner);
}

function calculate() {
  try {
    document.getElementById("errorContainer").innerHTML = "";
    const OUT = [];
    const card = (label, value, unit, flag) => ({ label, value, unit: unit || "", flag });

    /* ---- Inputs shorthand ---- */
    const I_E5 = getNum("I_E5"), I_E6 = getNum("I_E6"), I_E7 = getNum("I_E7");
    const I_E9 = getNum("I_E9"), I_E10 = getNum("I_E10"), I_E11 = getNum("I_E11"), I_E12 = getNum("I_E12");
    const I_E14 = getNum("I_E14"), I_E15 = getNum("I_E15"), I_E16 = getNum("I_E16");
    const I_E18 = getNum("I_E18"), I_E19 = getNum("I_E19"), I_E20 = getNum("I_E20");
    const I_E23 = getNum("I_E23"), I_E24 = getNum("I_E24"), I_E25 = getNum("I_E25"), I_E26 = getNum("I_E26");
    const I_E28 = getNum("I_E28"), I_E29 = getNum("I_E29"), I_E30 = getNum("I_E30"), I_E31 = getNum("I_E31");
    const I_E35 = getText("I_E35"), I_E36 = getNum("I_E36");
    const I_E38 = getText("I_E38"), I_E39 = getNum("I_E39");
    const I_E43 = getNum("I_E43"), I_E44 = getNum("I_E44"), I_E45 = getNum("I_E45"), I_E46 = getNum("I_E46");
    const I_E48 = getNum("I_E48"), I_E49 = getNum("I_E49"), I_E50 = getNum("I_E50"), I_E51 = getNum("I_E51");
    const I_E55 = getNum("I_E55");
    const I_E60 = getNum("I_E60"), I_E61 = getNum("I_E61"), I_E62 = getNum("I_E62");
    const I_E65 = getNum("I_E65"), I_E66 = getNum("I_E66"), I_E67 = getNum("I_E67");
    const I_E68 = getText("I_E68"), I_E70 = getNum("I_E70"), I_E72 = getNum("I_E72"), I_E75 = getNum("I_E75");
    const I_E76 = getText("I_E76");

    const sgNaClO2 = SG_NACLO2(I_E10);
    const sgHCl = SG_HCL(I_E11);

    if (I_E9 <= 0) throw new Error("Operating time must be greater than 0");
    if (I_E10 <= 0 || I_E11 <= 0) throw new Error("NaClO2 and HCl concentration must be greater than 0");

    /* =====================================================================
       OUTPUT DATAS
    ===================================================================== */
    const systemCapacity = 330; // Calculation!F24 — typed value; formula to follow later
    const chlorineDosed = I_E6 + I_E7;
    OUT.push({
      title: "Output Datas",
      cards: [
        card("Water Treated", I_E5, "m3/hr"),
        card("System Capacity", systemCapacity, "Kg/hr"),
        card("Chlorine Dosed", chlorineDosed, "ppm"),
        card("Output dosing", getNum("T_E343"), "ppm"),
        card("Operating time", I_E9, "hrs"),
        card("Sodium Chlorite (NaClO2) Concentration", I_E10, "%"),
        card("Hydrochloric Acid (HCl) Concentration", I_E11, "%"),
      ],
    });

    /* =====================================================================
       FEED REQUIREMENT
    ===================================================================== */
    const naclo2LPH = 553.0985915 / (I_E10 / 100) / sgNaClO2;
    const hclLPH = (178.5767235 * I_E12) / (I_E11 / 100) / sgHCl;
    const naclo2PerDay = naclo2LPH * I_E9;
    const hclPerDay = hclLPH * I_E9;
    OUT.push({
      title: "Feed Requirement",
      cards: [
        card("Sodium Chlorite (NaClO2)", naclo2LPH.toFixed(4), "LPH"),
        card("Hydrochloric Acid (HCl)", hclLPH.toFixed(4), "LPH"),
        card("Sodium Chlorite (NaClO2)", naclo2PerDay.toFixed(4), "Per day (ltrs)"),
        card("Hydrochloric Acid (HCl)", hclPerDay.toFixed(4), "Per day (ltrs)"),
      ],
    });

    /* =====================================================================
       MOTIVE WATER REQUIREMENT
    ===================================================================== */
    const T_E343 = getNum("T_E343"), T_E344 = getNum("T_E344"), T_E345 = getNum("T_E345");
    const motiveWaterM3hr = 330000 / (T_E343 / 1000) / 1000;
    OUT.push({
      title: "Motive Water Requiremnt",
      cards: [card("Motive Water Required", motiveWaterM3hr.toFixed(4), "m3/hr")],
    });

    /* Shared pipe-sizing helper: velocity(m/s), flow(m3/s) -> {inch, idM} */
    function sizeLine(flowM3s, velocity) {
      const inch = PIPE_INCH(Math.sqrt(((flowM3s * 4) / (velocity * Math.PI))) * 1000);
      const idM = ID_SCH80_MM(inch) / 1000;
      return { inch, idM };
    }
    function reynolds(sg, velocity, idM, viscosity) {
      return (sg * 1000 * velocity * idM) / viscosity;
    }
    const VISC_NACLO2 = 0.0025, VISC_HCL = 0.0018, VISC_WATER = 0.001;

    /* Generic segment head-loss: friction + minor-loss, in metres. */
    function segLoss(flowM3s, velocity, lengthM, kSumTerm, sg, visc) {
      const idM = ID_SCH80_MM(PIPE_INCH(Math.sqrt((flowM3s * 4) / (velocity * Math.PI)) * 1000)) / 1000;
      const vel = flowM3s / ((Math.PI * idM * idM) / 4);
      const re = reynolds(sg, vel, idM, visc);
      const f = frictionFactor(re);
      return f * (lengthM / idM) * ((vel * vel) / G) + kSumTerm * ((vel * vel) / G);
    }
    function lineInch(flowM3s, velocity) {
      return PIPE_INCH(Math.sqrt((flowM3s * 4) / (velocity * Math.PI)) * 1000);
    }

    /* Generic PP+FRP shell/bottom thickness (reused by every tank). */
    function tankThickness(designPressureBar, radiusM, stressPP, stressFRP, jointFRP) {
      const num = designPressureBar * 100000 * radiusM * 1000;
      const pp = Math.max(2, CEILING(Math.max(num / (stressPP * 1e6 - 0.6 * designPressureBar * 100000), 4), 2));
      const frp = Math.max(2, CEILING(Math.max(num / (stressFRP * 1e6 * jointFRP - 0.6 * designPressureBar * 100000), 3), 2));
      return { pp, frp, total: pp + frp, ppBottom: CEILING(pp * 1.2, 2), frpBottom: CEILING(frp * 1.2, 2), totalBottom: CEILING(pp * 1.2, 2) + CEILING(frp * 1.2, 2) };
    }

    /* =====================================================================
       UNLOADING PUMP
    ===================================================================== */
    const T_E7 = getNum("T_E7"), T_E9 = getNum("T_E9"), T_E10 = getNum("T_E10");
    const T_E26 = getNum("T_E26"), T_E28 = getNum("T_E28"), T_E29 = getNum("T_E29");

    const flowUPN = ((naclo2LPH * I_E9 * I_E14) / I_E15) * ((100 + T_E7) / 100) / I_E23 / 3600000;
    const flowUPH = ((hclLPH * I_E9 * I_E18) / I_E19) * ((100 + T_E26) / 100) / I_E28 / 3600000;
    const pumpCapUPN = ROUNDUP(flowUPN * 3600 * 1.15, 0);
    const pumpCapUPH = ROUNDUP(flowUPH * 3600 * 1.15, 0);

    const T_E46 = getNum("T_E46"), T_E47 = getNum("T_E47"), T_E48v = getNum("T_E48");
    const T_E78 = getNum("T_E78"), T_E79 = getNum("T_E79"), T_E80 = getNum("T_E80");
    const T_E62 = getNum("T_E62"), T_E94 = getNum("T_E94");
    const T_E60 = getNum("T_E60"), T_E92 = getNum("T_E92");
    const T_E75 = getNum("T_E75"), T_E107 = getNum("T_E107");

    const kSuctionUPN = minorLossSum("UPN_S", [["DV_OPEN", 1], ["DV_OPEN", 1], ["CV_SWING", 1], ["CV_SWING", 1], ["YS_CLEAN", 1], ["DV_OPEN", 0], ["PRV_OPEN", 0], ["PD_STANDARD", 0], ["FM_ROTA", 0]]);
    const kDischargeUPN = minorLossSum("UPN_D", [["DV_OPEN", 1], ["DV_OPEN", 1], ["CV_SWING", 1], ["CV_SWING", 1], ["YS_CLEAN", 1], ["CC_PVDF", 0], ["PRV_OPEN", 0], ["PD_STANDARD", 0], ["FM_ROTA", 0]]);
    const kSuctionUPH = minorLossSum("UPH_S", [["DV_OPEN", 1], ["DV_OPEN", 1], ["CV_SWING", 1], ["CV_SWING", 1], ["YS_CLEAN", 1], ["DV_OPEN", 0], ["PRV_OPEN", 0], ["PD_STANDARD", 0], ["FM_ROTA", 0]]);
    const kDischargeUPH = minorLossSum("UPH_D", [["DV_OPEN", 1], ["DV_OPEN", 1], ["CV_SWING", 1], ["CV_SWING", 1], ["YS_CLEAN", 1], ["CC_PVDF", 0], ["PRV_OPEN", 0], ["PD_STANDARD", 0], ["FM_ROTA", 0]]);

    function segParts(flow, velocity, length, kSum, sg, visc) {
      const idM = ID_SCH80_MM(PIPE_INCH(Math.sqrt((flow * 4) / (velocity * Math.PI)) * 1000)) / 1000;
      const vel = flow / ((Math.PI * idM * idM) / 4);
      const re = reynolds(sg, vel, idM, visc);
      const friction = frictionFactor(re) * (length / idM) * ((vel * vel) / G);
      const kTerm = kSum * ((vel * vel) / G);
      return { friction, kTerm, total: friction + kTerm };
    }

    const upnSuc = segParts(flowUPN, T_E46, I_E25, kSuctionUPN, sgNaClO2, VISC_NACLO2);
    const uphSuc = segParts(flowUPH, T_E78, I_E30, kSuctionUPH, sgHCl, VISC_HCL);
    const upnDis = segParts(flowUPN, T_E62, I_E26, kDischargeUPN, sgNaClO2, VISC_NACLO2);
    const uphDis = segParts(flowUPH, T_E94, I_E31, kDischargeUPH, sgHCl, VISC_HCL);

    const npshAvailUPN = npshAvail(10.33, T_E47 - T_E48v, upnSuc.friction, upnSuc.kTerm, false);
    const npshAvailUPH = npshAvail(10.33, T_E79 - T_E80, uphSuc.friction, uphSuc.kTerm, true);
    const npshSafetyUPN = npshAvailUPN - T_E60;
    const npshSafetyUPH = npshAvailUPH - T_E92;

    /* Destination tank heights (bulk storage tank) needed for TDH — computed
       here first since the Bulk Storage Tank section below reuses them too.
       NOTE: this chain (tank sizing) does NOT divide by filling time — that
       only applies to the pump/line-size/NPSH chain (flowUPN/flowUPH above),
       which is a materially different quantity despite the shared inputs. */
    const bulkChainNaClO2 = ((naclo2LPH * I_E9 * I_E14) / I_E15) * ((100 + T_E7) / 100);
    const bulkChainHCl = ((hclLPH * I_E9 * I_E18) / I_E19) * ((100 + T_E26) / 100);
    const bulkDiaCubeNaClO2 = Math.pow((CEILING(bulkChainNaClO2, 500) / 1000 * 4) / (Math.PI * T_E9), 1 / 3);
    const bulkDiaCubeHCl = Math.pow((CEILING(bulkChainHCl, 500) / 1000 * 4) / (Math.PI * T_E28), 1 / 3);
    const bulkHRawNaClO2 = bulkDiaCubeNaClO2 * 1.5;
    const bulkHRawHCl = bulkDiaCubeHCl * 1.5;
    const bulkDiaNaClO2 = CEILING(bulkDiaCubeNaClO2 * 1000, 50) / 1000;
    const bulkDiaHCl = CEILING(bulkDiaCubeHCl * 1000, 50) / 1000;
    const bulkHeightNaClO2 = (CEILING(bulkHRawNaClO2 * 1000, 50) + CEILING(bulkHRawNaClO2 * (T_E10 / 100) * 1000, 50)) / 1000;
    const bulkHeightHCl = (CEILING(bulkHRawHCl * 1000, 50) + CEILING(bulkHRawHCl * (T_E29 / 100) * 1000, 50)) / 1000;

    const tdhUPN = (bulkHeightNaClO2 + 0.3 - (T_E47 - T_E48v) + upnSuc.total + upnDis.total) * (T_E75 / 100 + 1);
    const tdhUPH = (bulkHeightHCl + 0.3 - (T_E79 - T_E80) + uphSuc.total + uphDis.total) * (T_E107 / 100 + 1);

    OUT.push({
      title: "Unloading Pump",
      cards: [
        card("Pump Capacity (NaClO2)", pumpCapUPN, "m3/hr"),
        card("Pump Capacity (HCl)", pumpCapUPH, "m3/hr"),
        card("Line Size Suction (NaClO2)", lineInch(flowUPN, T_E46), "inch"),
        card("Line Size Suction (HCl)", lineInch(flowUPH, T_E78), "inch"),
        card("NPSH Required (NaClO2)", T_E60, "m"),
        card("NPSH Required (HCl)", T_E92, "m"),
        card("NPSH Available (NaClO2)", npshAvailUPN.toFixed(4), "m"),
        card("NPSH Available (HCl)", npshAvailUPH.toFixed(4), "m"),
        card("NPSH Safety (NaClO2)", npshSafetyUPN.toFixed(4), "m"),
        card("NPSH Safety (HCl)", npshSafetyUPH.toFixed(4), "m"),
        card("NPSH Safety Check (NaClO2)", npshAvailUPN > T_E60 + 1 ? "SAFE" : "CHECK NPSH", "", npshAvailUPN > T_E60 + 1 ? "safe" : "warn"),
        card("NPSH Safety Check (HCl)", npshAvailUPH > T_E92 + 1 ? "SAFE" : "CHECK NPSH", "", npshAvailUPH > T_E92 + 1 ? "safe" : "warn"),
        card("Line Size Discharge (NaClO2)", lineInch(flowUPN, T_E62), "inch"),
        card("Line Size Discharge (HCl)", lineInch(flowUPH, T_E94), "inch"),
        card("Total Dynamic Head (NaClO2)", tdhUPN.toFixed(4), "m"),
        card("Total Dynamic Head (HCl)", tdhUPH.toFixed(4), "m"),
      ],
    });

    /* =====================================================================
       BULK STORAGE TANK REQUIREMENT (KL)
    ===================================================================== */
    const T_E13 = getNum("T_E13"), T_E15 = getNum("T_E15"), T_E19 = getNum("T_E19"), T_E20 = getNum("T_E20");
    const T_E32 = getNum("T_E32"), T_E34 = getNum("T_E34"), T_E38 = getNum("T_E38"), T_E39 = getNum("T_E39");
    const bulkCapNaClO2KL = naclo2PerDay * I_E14 / 1000;
    const bulkCapHClKL = hclPerDay * I_E18 / 1000;
    const bulkCalcVolNaClO2 = (Math.PI * Math.pow(bulkDiaNaClO2, 2) * bulkHeightNaClO2) / 4;
    const bulkCalcVolHCl = (Math.PI * Math.pow(bulkDiaHCl, 2) * bulkHeightHCl) / 4;
    const bulkAdeqNaClO2 = (bulkCalcVolNaClO2 * 1000) / bulkChainNaClO2;
    const bulkAdeqHCl = (bulkCalcVolHCl * 1000) / bulkChainHCl;
    const bulkDesignPNaClO2 = (sgNaClO2 * 1000 * 9.81 * bulkHRawNaClO2) / 100000 * 2;
    const bulkDesignPHCl = (sgHCl * 1000 * 9.81 * bulkHRawHCl) / 100000 * T_E32;
    const bulkThkNaClO2 = tankThickness(bulkDesignPNaClO2, bulkDiaNaClO2 / 2, T_E15, T_E19, T_E20);
    const bulkThkHCl = tankThickness(bulkDesignPHCl, bulkDiaHCl / 2, T_E34, T_E38, T_E39);

    OUT.push({
      title: "Bulk Storage Tank Requirement (KL)",
      cards: [
        card("NaClO2 Storage Days", I_E14, "Days"),
        card("HCl Storage Days", I_E18, "Days"),
        card("NaClO2 Bulk Storage Tank Capacity", bulkCapNaClO2KL.toFixed(4), "KL"),
        card("HCl Bulk Storage Tank Capacity", bulkCapHClKL.toFixed(4), "KL"),
        card("No.of Tanks (NaClO2)", I_E15, "Tanks"),
        card("No.of Tanks (HCl)", I_E19, "Tanks"),
        card("Tank Volume (NaClO2)", CEILING(bulkChainNaClO2, 500) / 1000, "m3"),
        card("Tank Volume (HCl)", CEILING(bulkChainHCl, 500) / 1000, "m3"),
        card("Diameter (NaClO2)", bulkDiaNaClO2, "m"),
        card("Diameter (HCl)", bulkDiaHCl, "m"),
        card("Height (NaClO2)", bulkHeightNaClO2, "m"),
        card("Height (HCl)", bulkHeightHCl, "m"),
        card("Calculated Volume (NaClO2)", bulkCalcVolNaClO2.toFixed(4), "m3"),
        card("Calculated Volume (HCl)", bulkCalcVolHCl.toFixed(4), "m3"),
        card("Adequacy Ratio (NaClO2)", bulkAdeqNaClO2.toFixed(4)),
        card("Adequacy Ratio (HCl)", bulkAdeqHCl.toFixed(4)),
        card("Adequacy Status (NaClO2)", bulkAdeqNaClO2 >= 1 ? "OK" : "UNDERSIZED", "", bulkAdeqNaClO2 >= 1 ? "safe" : "warn"),
        card("Adequacy Status (HCl)", bulkAdeqHCl >= 1 ? "OK" : "UNDERSIZED", "", bulkAdeqHCl >= 1 ? "safe" : "warn"),
        card("Design Pressure Hydrostatic (NaClO2)", bulkDesignPNaClO2.toFixed(4), "Bar"),
        card("Design Pressure Hydrostatic (HCl)", bulkDesignPHCl.toFixed(4), "Bar"),
        card("Final PP Inner Layer (NaClO2)", bulkThkNaClO2.pp, "mm"),
        card("Final PP Inner Layer (HCl)", bulkThkHCl.pp, "mm"),
        card("Final FRP Outer Layer (NaClO2)", bulkThkNaClO2.frp, "mm"),
        card("Final FRP Outer Layer (HCl)", bulkThkHCl.frp, "mm"),
        card("Final Total Shell Thickness (NaClO2)", bulkThkNaClO2.total, "mm"),
        card("Final Total Shell Thickness (HCl)", bulkThkHCl.total, "mm"),
        card("PP Bottom Thickness (NaClO2)", bulkThkNaClO2.ppBottom, "mm"),
        card("PP Bottom Thickness (HCl)", bulkThkHCl.ppBottom, "mm"),
        card("FRP Bottom Thickness (NaClO2)", bulkThkNaClO2.frpBottom, "mm"),
        card("FRP Bottom Thickness (HCl)", bulkThkHCl.frpBottom, "mm"),
        card("Total Bottom Thickness (NaClO2)", bulkThkNaClO2.totalBottom, "mm"),
        card("Total Bottom Thickness (HCl)", bulkThkHCl.totalBottom, "mm"),
        card("Level Sensor Nozzle (NaClO2)", getNum("T_E23"), "NB"),
        card("Level Sensor Nozzle (HCl)", getNum("T_E42"), "NB"),
      ],
    });

    /* =====================================================================
       MEASURING TANK — volume/diameter/height (needed for Transfer Pump TDH)
    ===================================================================== */
    const T_E113 = getNum("T_E113"), T_E115 = getNum("T_E115"), T_E116 = getNum("T_E116"), T_E119 = getNum("T_E119");
    const T_E121 = getNum("T_E121"), T_E125 = getNum("T_E125"), T_E126 = getNum("T_E126");
    const T_E153 = getNum("T_E153"), T_E156 = getNum("T_E156"), T_E157 = getNum("T_E157");
    const T_E162 = getNum("T_E162"), T_E166 = getNum("T_E166"), T_E167 = getNum("T_E167");

    const measuringVolNaClO2 = CEILING(naclo2LPH * I_E36 * ((100 + T_E113) / 100), 500) / 1000;
    const measuringVolHCl = CEILING(hclLPH * I_E39 * ((100 + T_E153) / 100), 500) / 1000;
    const measDiaCubeNaClO2 = Math.pow((measuringVolNaClO2 * 4) / (Math.PI * T_E115), 1 / 3);
    const measDiaCubeHCl = Math.pow((measuringVolHCl * 4) / (Math.PI * T_E156), 1 / 3);
    const measHRawNaClO2 = measDiaCubeNaClO2 * 1.5;
    const measHRawHCl = measDiaCubeHCl * 1.5;
    const measDiaNaClO2 = CEILING(measDiaCubeNaClO2 * 1000, 50) / 1000;
    const measDiaHCl = CEILING(measDiaCubeHCl * 1000, 50) / 1000;
    const measHeightNaClO2 = (CEILING(measHRawNaClO2 * 1000, 50) + CEILING(measHRawNaClO2 * (T_E116 / 100) * 1000, 50)) / 1000;
    const measHeightHCl = (CEILING(measHRawHCl * 1000, 50) + CEILING(measHRawHCl * (T_E157 / 100) * 1000, 50)) / 1000;
    const measCalcVolNaClO2 = (Math.PI * Math.pow(measDiaNaClO2, 2) * measHeightNaClO2) / 4;
    const measCalcVolHCl = (Math.PI * Math.pow(measDiaHCl, 2) * measHeightHCl) / 4;
    const measAdeqNaClO2 = (measCalcVolNaClO2 * 1000) / (naclo2LPH * I_E36 * ((100 + T_E113) / 100));
    const measAdeqHCl = (measCalcVolHCl * 1000) / (hclLPH * I_E39 * ((100 + T_E153) / 100));
    const measDesignPNaClO2 = (sgNaClO2 * 1000 * 9.81 * measHRawNaClO2) / 100000 * T_E119;
    const measDesignPHCl = (sgHCl * 1000 * 9.81 * measHRawHCl) / 100000 * 2;
    const measThkNaClO2 = tankThickness(measDesignPNaClO2, measDiaNaClO2 / 2, T_E121, T_E125, T_E126);
    const measThkHCl = tankThickness(measDesignPHCl, measDiaHCl / 2, T_E162, T_E166, T_E167);

    /* =====================================================================
       TRANSFER PUMP
    ===================================================================== */
    const T_E211 = getNum("T_E211"), T_E212 = getNum("T_E212"), T_E213 = getNum("T_E213");
    const T_E243 = getNum("T_E243"), T_E244 = getNum("T_E244"), T_E245 = getNum("T_E245");
    const T_E227 = getNum("T_E227"), T_E259 = getNum("T_E259");
    const T_E225 = getNum("T_E225"), T_E257 = getNum("T_E257");
    const T_E240 = getNum("T_E240"), T_E272 = getNum("T_E272");

    const flowTPN = measuringVolNaClO2 / (I_E43 / 60) / 3600;
    const flowTPH = measuringVolHCl / (I_E48 / 60) / 3600;
    const pumpCapTPN = ROUNDUP((measuringVolNaClO2 / (I_E43 / 60)) * 1.15, 0);
    const pumpCapTPH = ROUNDUP((measuringVolHCl / (I_E48 / 60)) * 1.15, 0);

    const kSuctionTPN = minorLossSum("TPN_S", [["DV_OPEN", 1], ["DV_OPEN", 1], ["CV_SWING", 1], ["CV_SWING", 1], ["YS_CLEAN", 1], ["DV_OPEN", 0], ["PRV_OPEN", 0], ["PD_STANDARD", 0], ["FM_ROTA", 0]]);
    const kDischargeTPN = minorLossSum("TPN_D", [["DV_OPEN", 1], ["DV_OPEN", 1], ["CV_SWING", 1], ["CV_SWING", 1], ["YS_CLEAN", 0], ["CC_PVDF", 0], ["PRV_OPEN", 0], ["PD_STANDARD", 0], ["FM_ROTA", 0]]);
    const kSuctionTPH = minorLossSum("TPH_S", [["DV_OPEN", 1], ["DV_OPEN", 1], ["CV_SWING", 1], ["CV_SWING", 1], ["YS_CLEAN", 1], ["DV_OPEN", 0], ["PRV_OPEN", 0], ["PD_STANDARD", 0], ["FM_ROTA", 0]]);
    const kDischargeTPH = minorLossSum("TPH_D", [["DV_OPEN", 1], ["DV_OPEN", 1], ["CV_SWING", 1], ["CV_SWING", 1], ["YS_CLEAN", 0], ["CC_PVDF", 0], ["PRV_OPEN", 0], ["PD_STANDARD", 0], ["FM_ROTA", 0]]);

    const tpnSuc = segParts(flowTPN, T_E211, I_E45, kSuctionTPN, sgNaClO2, VISC_NACLO2);
    const tphSuc = segParts(flowTPH, T_E243, I_E50, kSuctionTPH, sgHCl, VISC_HCL);
    const tpnDis = segParts(flowTPN, T_E227, I_E46, kDischargeTPN, sgNaClO2, VISC_NACLO2);
    const tphDis = segParts(flowTPH, T_E259, I_E51, kDischargeTPH, sgHCl, VISC_HCL);

    const npshAvailTPN = npshAvail(10.33, T_E212 - T_E213, tpnSuc.friction, tpnSuc.kTerm, false);
    const npshAvailTPH = npshAvail(10.33, T_E244 - T_E245, tphSuc.friction, tphSuc.kTerm, true);
    const npshSafetyTPN = npshAvailTPN - T_E225;
    const npshSafetyTPH = npshAvailTPH - T_E257;

    const tdhTPN = ROUNDUP((measHeightNaClO2 + 0.3 - (T_E212 - T_E213) + tpnSuc.total + tpnDis.total) * (T_E240 / 100 + 1), 0);
    const tdhTPH = ROUNDUP((measHeightHCl + 0.3 - (T_E244 - T_E245) + tphSuc.total + tphDis.total) * (T_E272 / 100 + 1), 0);

    OUT.push({
      title: "Transfer Pump",
      cards: [
        card("Pump Capacity (NaClO2)", pumpCapTPN, "m3/hr"),
        card("Pump Capacity (HCl)", pumpCapTPH, "m3/hr"),
        card("Line Size Suction (NaClO2)", lineInch(flowTPN, T_E211), "inch"),
        card("Line Size Suction (HCl)", lineInch(flowTPH, T_E243), "inch"),
        card("NPSH Required (NaClO2)", T_E225, "m"),
        card("NPSH Required (HCl)", T_E257, "m"),
        card("NPSH Available (NaClO2)", npshAvailTPN.toFixed(4), "m"),
        card("NPSH Available (HCl)", npshAvailTPH.toFixed(4), "m"),
        card("NPSH Safety (NaClO2)", npshSafetyTPN.toFixed(4), "m"),
        card("NPSH Safety (HCl)", npshSafetyTPH.toFixed(4), "m"),
        card("NPSH Safety Check (NaClO2)", npshAvailTPN > T_E225 + 1 ? "SAFE" : "CHECK NPSH", "", npshAvailTPN > T_E225 + 1 ? "safe" : "warn"),
        card("NPSH Safety Check (HCl)", npshAvailTPH > T_E257 + 1 ? "SAFE" : "CHECK NPSH", "", npshAvailTPH > T_E257 + 1 ? "safe" : "warn"),
        card("Line Size Discharge (NaClO2)", lineInch(flowTPN, T_E227), "inch"),
        card("Line Size Discharge (HCl)", lineInch(flowTPH, T_E259), "inch"),
        card("Total Dynamic Head (NaClO2)", tdhTPN, "m"),
        card("Total Dynamic Head (HCl)", tdhTPH, "m"),
      ],
    });

    /* =====================================================================
       MEASURING TANK (output section)
    ===================================================================== */
    OUT.push({
      title: "Measuring Tank",
      cards: [
        card("Autonomy hours (NaClO2)", I_E36, "hrs/day"),
        card("Autonomy hours (HCl)", I_E39, "hrs/day"),
        card("Tank Volume (NaClO2)", measuringVolNaClO2, "m3"),
        card("Tank Volume (HCl)", measuringVolHCl, "m3"),
        card("Tank Type (NaClO2)", I_E35),
        card("Tank Type (HCl)", I_E38),
        card("Diameter (NaClO2)", measDiaNaClO2, "m"),
        card("Diameter (HCl)", measDiaHCl, "m"),
        card("Height (NaClO2)", measHeightNaClO2, "m"),
        card("Height (HCl)", measHeightHCl, "m"),
        card("Calculated Volume (NaClO2)", measCalcVolNaClO2.toFixed(4), "m3"),
        card("Calculated Volume (HCl)", measCalcVolHCl.toFixed(4), "m3"),
        card("Adequacy Ratio (NaClO2)", measAdeqNaClO2.toFixed(4)),
        card("Adequacy Ratio (HCl)", measAdeqHCl.toFixed(4)),
        card("Adequacy Status (NaClO2)", measAdeqNaClO2 >= 1 ? "OK" : "UNDERSIZED", "", measAdeqNaClO2 >= 1 ? "safe" : "warn"),
        card("Adequacy Status (HCl)", measAdeqHCl >= 1 ? "OK" : "UNDERSIZED", "", measAdeqHCl >= 1 ? "safe" : "warn"),
        card("Design Pressure Hydrostatic (NaClO2)", measDesignPNaClO2.toFixed(4), "Bar"),
        card("Design Pressure Hydrostatic (HCl)", measDesignPHCl.toFixed(4), "Bar"),
        card("Final PP Inner Layer (NaClO2)", measThkNaClO2.pp, "mm"),
        card("Final PP Inner Layer (HCl)", measThkHCl.pp, "mm"),
        card("Final FRP Outer Layer (NaClO2)", measThkNaClO2.frp, "mm"),
        card("Final FRP Outer Layer (HCl)", measThkHCl.frp, "mm"),
        card("Final Total Shell Thickness (NaClO2)", measThkNaClO2.total, "mm"),
        card("Final Total Shell Thickness (HCl)", measThkHCl.total, "mm"),
        card("PP Bottom Thickness (NaClO2)", measThkNaClO2.ppBottom, "mm"),
        card("PP Bottom Thickness (HCl)", measThkHCl.ppBottom, "mm"),
        card("FRP Bottom Thickness (NaClO2)", measThkNaClO2.frpBottom, "mm"),
        card("FRP Bottom Thickness (HCl)", measThkHCl.frpBottom, "mm"),
        card("Total Bottom Thickness (NaClO2)", measThkNaClO2.totalBottom, "mm"),
        card("Total Bottom Thickness (HCl)", measThkHCl.totalBottom, "mm"),
        card("Level Sensor Nozzle (NaClO2)", getNum("T_E129"), "NB"),
        card("Level Sensor Nozzle (HCl)", getNum("T_E170"), "NB"),
        card("Level Gauge Top (NaClO2)", getNum("T_E130"), "NB"),
        card("Level Gauge Top (HCl)", getNum("T_E171"), "NB"),
        card("Level Gauge Bottom (NaClO2)", getNum("T_E131"), "NB"),
        card("Level Gauge Bottom (HCl)", getNum("T_E172"), "NB"),
      ],
    });

    /* =====================================================================
       FUME ABSORBERS (HCl bulk storage tank + HCl measuring tank)
    ===================================================================== */
    function fumeAbsorber(flowLPH, breathingPct, gasVel, hd) {
      const dia = Math.max(300, Math.sqrt((4 * ((flowLPH / 1000) * (1 + breathingPct / 100))) / (3600 * gasVel) / Math.PI) * 1000) / 1000;
      const height = hd * dia * 1.2;
      const volume = Math.ceil(Math.PI * Math.pow(dia / 2, 2) * height * 1000);
      return { dia, height, volume };
    }
    const T_E194 = getNum("T_E194"), T_E196 = getNum("T_E196"), T_E197 = getNum("T_E197");
    const T_E201 = getNum("T_E201"), T_E203 = getNum("T_E203"), T_E204 = getNum("T_E204");
    const fumeBulk = fumeAbsorber(hclLPH, T_E194, T_E196, T_E197);
    const fumeMeas = fumeAbsorber(hclLPH, T_E201, T_E203, T_E204);
    OUT.push({
      title: "Fume Absorbers (HCl)",
      cards: [
        card("Volume (HCl Bulk Storage Tank)", fumeBulk.volume, "Litres"),
        card("Diameter (HCl Bulk Storage Tank)", fumeBulk.dia.toFixed(3), "m"),
        card("Total Height (HCl Bulk Storage Tank)", fumeBulk.height.toFixed(4), "m"),
        card("Volume (HCl Measuring Tank)", fumeMeas.volume, "Litres"),
        card("Diameter (HCl Measuring Tank)", fumeMeas.dia.toFixed(3), "m"),
        card("Total Height (HCl Measuring Tank)", fumeMeas.height.toFixed(4), "m"),
      ],
    });

    /* =====================================================================
       SHARED HYDRAULICS — motive water / booster pump / reactor chain.
       Variable names (step1..step30) mirror the PDF's own Step1..Step30
       table for "Discharge Pressure NaClO2" (Input!K121) verbatim, since
       this is the single most convoluted formula in the source document
       and several other outputs (Reactor Q/Volume/Diameter/Height, Booster
       Pump Yes/No, Motive Water line sizes) reuse these same steps.
    ===================================================================== */
    const T_E293 = getNum("T_E293"), T_E294 = getNum("T_E294"), T_E295 = getNum("T_E295"), T_E307 = getNum("T_E307");
    const T_E277 = getNum("T_E277"), T_E278 = getNum("T_E278"), T_E279 = getNum("T_E279"), T_E291 = getNum("T_E291");
    const T_E362 = getNum("T_E362"), T_E363 = getNum("T_E363"), T_E364 = getNum("T_E364"), T_E379 = getNum("T_E379");
    const T_E393 = getNum("T_E393"), T_E395 = getNum("T_E395"), T_E397 = getNum("T_E397"), T_E398 = getNum("T_E398");
    const T_E399 = getNum("T_E399"), T_E401 = getNum("T_E401"), T_E402 = getNum("T_E402");
    const T_E406 = getNum("T_E406"), T_E407 = getNum("T_E407"), T_E408 = getNum("T_E408"), T_E409 = getNum("T_E409");
    const T_E414 = getNum("T_E414"), T_E415 = getNum("T_E415"), T_E416 = getNum("T_E416"), T_E417 = getNum("T_E417"), T_E418 = getNum("T_E418");
    const T_E427 = getNum("T_E427"), T_E430 = getNum("T_E430"), T_E431 = getNum("T_E431"), T_E432 = getNum("T_E432");
    const T_E376 = getNum("T_E376");

    const kMW = 3 * getNum("MW_DV_1") + 3 * getNum("MW_DV_2") + 3 * getNum("MW_CV_1") + 3 * getNum("MW_CV_2") + 2 * getNum("MW_YS") + 3 * getNum("MW_FM");
    const T_E357 = getNum("T_E357");
    const kBoosterSuc = minorLossSum("BP_S", [["DV_OPEN", 1], ["DV_OPEN", 1], ["CV_SWING", 1], ["CV_SWING", 1], ["YS_CLEAN", 0], ["CC_PVDF", 0], ["PRV_OPEN", 0], ["PD_STANDARD", 0], ["FM_ROTA", 0]]);
    const kBoosterDis = minorLossSum("BP_D", [["DV_OPEN", 1], ["DV_OPEN", 1], ["CV_SWING", 1], ["CV_SWING", 1], ["YS_CLEAN", 0], ["CC_PVDF", 0], ["PRV_OPEN", 0], ["PD_STANDARD", 0], ["FM_ROTA", 0]]);
    const kReactorOutlet = minorLossSum("RX_D", [["DV_OPEN", 1], ["DV_OPEN", 1], ["CV_SWING", 1], ["CV_SWING", 1], ["YS_CLEAN", 0], ["CC_PVDF", 0], ["PRV_OPEN", 0], ["PD_STANDARD", 0], ["FM_ROTA", 0]]);
    const kDPNSuc = minorLossSum("DPN_S", [["DV_OPEN", 1], ["DV_OPEN", 1], ["CV_SWING", 1], ["CV_SWING", 1], ["YS_CLEAN", 1], ["CC_PVDF", 1], ["PRV_OPEN", 0], ["PD_STANDARD", 0], ["FM_ROTA", 0]]);
    const kDPNDis = minorLossSum("DPN_D", [["DV_OPEN", 1], ["DV_OPEN", 1], ["CV_SWING", 1], ["CV_SWING", 0], ["YS_CLEAN", 0], ["CC_PVDF", 0], ["PRV_OPEN", 1], ["PD_STANDARD", 1], ["FM_ROTA", 1]]);

    const motiveWaterM3s = motiveWaterM3hr / 3600;
    const step1 = ID_SCH80_MM(PIPE_INCH(Math.sqrt((motiveWaterM3s * 4) / (1.5 * Math.PI)) * 1000)) / 1000;
    const step2 = ID_SCH80_MM(PIPE_INCH(Math.sqrt((motiveWaterM3s * 4) / (T_E362 * Math.PI)) * 1000)) / 1000;
    const step3 = ID_SCH80_MM(PIPE_INCH(Math.sqrt((motiveWaterM3s * 4) / (T_E345 * Math.PI)) * 1000)) / 1000;
    const flowDPN = naclo2LPH / 3600000;
    const flowDPH = hclLPH / 3600000;
    const step4b = ID_SCH80_MM(PIPE_INCH(Math.sqrt((flowDPN * 4) / (0.5 * Math.PI)) * 1000)) / 1000;
    const step5 = ID_SCH80_MM(PIPE_INCH(Math.sqrt((flowDPN * 4) / (T_E277 * Math.PI)) * 1000)) / 1000;
    const step6 = motiveWaterM3hr + hclLPH / 1000 + naclo2LPH / 1000; // Q,Total
    const step7 = motiveWaterM3s / ((Math.PI * step1 * step1) / 4);
    const step8 = step7 * step7;
    const step9 = step6 * 1000 / 3600000; // Q,Total in m3/s
    const step10 = step6 * 0.008333333333;
    const step11 = motiveWaterM3s / ((Math.PI * step2 * step2) / 4);
    const step12 = motiveWaterM3s / ((Math.PI * step3 * step3) / 4);
    const step13 = step11 * step11;
    const step14 = step12 * step12;
    const step15 = flowDPN / ((Math.PI * step4b * step4b) / 4);
    const step16 = step15 * step15;
    const step17 = Math.pow((step10 * 4) / (T_E397 * Math.PI), 1 / 3);
    const step18 = flowDPN / ((Math.PI * step5 * step5) / 4);
    const step19 = step18 * step18;
    const step20 = T_E397 * step17;
    const step21 = ID_SCH80_MM(PIPE_INCH(Math.sqrt((step9 * 4) / (T_E393 * Math.PI)) * 1000)) / 1000;
    const step22 = (T_E344 * 1000 * step7 * step1) / 0.001;
    const step23 = (T_E344 * 1000 * step11 * step2) / 0.001;
    const step24r = (T_E344 * 1000 * step12 * step3) / 0.001;
    const step25 = (sgNaClO2 * 1000 * step15 * step4b) / 0.0025;
    const step26 = (sgNaClO2 * 1000 * step18 * step5) / 0.0025;
    const step27 = ROUNDUP(step20 + (T_E398 / 100) * step20, 1);
    const step28 = (1000 * (step9 / ((Math.PI * step21 * step21) / 4)) * step21) / 0.001;
    const step17r1 = ROUNDUP(step17, 1);
    const step29 = (150 * T_E427 * ((4 * (((100 + T_E395) / 100) * step10 * 0.6)) / (Math.PI * step17r1 * step17r1)) * 0.02 * 0.36) / (step17 * step17 * 0.064 * 100000);

    const sumpTerm = (I_E70 * 1000 * 9.81) / 100000 + 0.2;
    const step30 =
      ((9810 *
        (I_E67 +
          frictionFactor(step28) * (I_E66 / step1) * ((sumpTerm * sumpTerm) / G) +
          kReactorOutlet * ((sumpTerm * sumpTerm) / G))) /
        100000 +
        sumpTerm +
        (Math.max(step29, 0.5) + T_E430 + T_E431 + (9810 * step27) / 100000 + T_E432) +
        (T_E344 * 1000 * 9.81 * (step27 + 1 + frictionFactor(step22) * (T_E379 / step1) * (step8 / G) + kBoosterDis * (step8 / G))) / 100000 +
        (T_E344 * 1000 * 9.81 * (T_E363 + frictionFactor(step23) * (T_E364 / step2) * (step13 / G) + kBoosterSuc * (step13 / G))) / 100000 +
        (T_E344 * 1000 * 9.81 * (I_E61 + frictionFactor(step24r) * (I_E62 / step3) * (step14 / G) + kMW * (step14 / G))) / 100000) *
      (100000 / 9810) *
      (T_E357 / 100 + 1);

    const boosterRequired = I_E60 > (T_E344 * 1000 * 9.81 * step30) / 100000 ? "No" : "Yes";
    const boosterHeadRequired = (step30 - (I_E60 * 100000) / 9810) * 1.5; // K129 — shown as-is, not rounded
    const boosterHeadAvailable = boosterRequired === "Yes" ? I_E60 + (9810 * CEILING(boosterHeadRequired, 10)) / 100000 : I_E60;

    const dischargePressureNaClO2 =
      (sgNaClO2 *
        1000 *
        9.81 *
        (T_E294 -
          (T_E278 - T_E279) +
          (frictionFactor(step26) * (I_E55 / step5) * (step19 / G) + kDPNSuc * (step19 / G)) +
          (frictionFactor(step25) * (T_E295 / step4b) * (step16 / G) + kDPNDis * (step16 / G)) +
          boosterHeadAvailable * 10.2) *
        (T_E307 / 100 + 1)) /
      100000;

    const npshAvailDPN = npshAvail(10.33, T_E278 - T_E279, frictionFactor(step26) * (I_E55 / step5) * (step19 / G), kDPNSuc * (step19 / G), true);
    const npshSafetyDPN = npshAvailDPN - T_E291;

    const dphFlow = hclLPH / 3600000;
    const dphIdM = ID_SCH80_MM(PIPE_INCH(Math.sqrt((dphFlow * 4) / (0.3 * Math.PI)) * 1000)) / 1000;
    const dphVel = dphFlow / ((Math.PI * dphIdM * dphIdM) / 4);
    const dphRe = reynolds(sgHCl, dphVel, dphIdM, VISC_HCL);
    const dphFriction = frictionFactor(dphRe) * (10 / dphIdM) * ((dphVel * dphVel) / G);
    const npshAvailDPH = 10.43 - (dphFriction + (0.3 + dphFriction + (15.5 * (dphVel * dphVel)) / G));
    const npshSafetyDPH = npshAvailDPH - 2.5;

    OUT.push({
      title: "Dosing Pump",
      cards: [
        card("Pump Capacity (NaClO2)", ROUNDUP(naclo2LPH * 1.25, 0), "LPH"),
        card("Pump Capacity (HCl)", ROUNDUP(hclLPH * 1.25, 0), "LPH"),
        card("Margin (NaClO2)", ((naclo2LPH / ROUNDUP(naclo2LPH * 1.25, 0)) * 100).toFixed(4), "%"),
        card("Margin (HCl)", ((hclLPH / ROUNDUP(hclLPH * 1.25, 0)) * 100).toFixed(4), "%"),
        card("Line Size Suction (NaClO2)", lineInch(flowDPN, T_E277), "inch"),
        card("Line Size Suction (HCl)", lineInch(flowDPH, 0.3), "inch"),
        card("NPSH Required (NaClO2)", T_E291, "m"),
        card("NPSH Required (HCl)", 2.5, "m"),
        card("NPSH Available (NaClO2)", npshAvailDPN.toFixed(4), "m"),
        card("NPSH Available (HCl)", npshAvailDPH.toFixed(4), "m"),
        card("NPSH Safety (NaClO2)", npshSafetyDPN.toFixed(4), "m"),
        card("NPSH Safety (HCl)", npshSafetyDPH.toFixed(4), "m"),
        card("NPSH Safety Check (NaClO2)", npshAvailDPN > T_E291 + 1 ? "SAFE" : "CHECK NPSH", "", npshAvailDPN > T_E291 + 1 ? "safe" : "warn"),
        card("NPSH Safety Check (HCl)", npshAvailDPH > 3.5 ? "SAFE" : "CHECK NPSH", "", npshAvailDPH > 3.5 ? "safe" : "warn"),
        card("Line Size Discharge (NaClO2)", "1.5", "inch"),
        card("Line Size Discharge (HCl)", "1.5", "inch"),
        card("Discharge Pressure (NaClO2)", dischargePressureNaClO2.toFixed(4), "Bar"),
      ],
    });

    OUT.push({
      title: "Motive Water & Booster Pump",
      cards: [
        card("Target concentration", T_E343, "ppm"),
        card("Motive Water Required", motiveWaterM3hr.toFixed(4), "m3/hr"),
        card("Water pressure from client", I_E60, "Bar"),
        card("Line Size (Motive Water Main)", PIPE_INCH(Math.sqrt((motiveWaterM3s * 4) / (T_E345 * Math.PI)) * 1000), "inch"),
        card("Booster Pump Required", boosterRequired, "", boosterRequired === "Yes" ? "warn" : "safe"),
        card("Booster Pump Flowrate", motiveWaterM3hr.toFixed(4), "m3/hr"),
        card("Booster Pump Head Required", (boosterHeadRequired).toFixed(4), "m"),
        card("Line Size (Booster Discharge)", PIPE_INCH(Math.sqrt((motiveWaterM3s * 4) / (1.5 * Math.PI)) * 1000), "inch"),
        card("NPSH Available (Booster)", (10.33 + T_E363 - 0.2 - (frictionFactor(step23) * (T_E364 / step2) * (step13 / G) + (T_E363 + frictionFactor(step23) * (T_E364 / step2) * (step13 / G) + kBoosterSuc * (step13 / G)))).toFixed(4), "m"),
        card("NPSH Required (Booster)", T_E376, "m"),
      ],
    });

    /* =====================================================================
       REACTOR — one physical vessel; Q,Total/Volume/Diameter/Height reuse
       step6/step9/step10/step17/step20/step27 from the hydraulics block above.
    ===================================================================== */
    const reactorDia = step17r1; // ROUNDUP(step17, 1)
    const reactorHeight = step27; // ROUNDUP(step20 + freeboard, 1)
    const reactorVolumeLtrs = ((100 + T_E395) / 100) * step10 * 1000;
    const reactorActualVolumeLtrs = ((Math.PI * reactorDia * reactorDia * reactorHeight) / 4) * 1000;
    const reactorPressureBar = Math.max(ROUNDUP(boosterHeadAvailable * 1.5, 1), ROUNDUP((boosterHeadAvailable + 1) * (1 + T_E399 / 100), 0));
    const hydrotestPressureBar = reactorPressureBar * T_E402;
    const reactorPressureScaled = reactorPressureBar / 10;

    function reactorThk(radiusMm, stress, jointEff, corrosion, minThk) {
      const raw = (reactorPressureScaled * radiusMm) / (stress * jointEff - 0.6 * reactorPressureScaled) + corrosion;
      return Math.ceil(Math.max(raw, minThk) - 1e-9);
    }
    const shellFRP = reactorThk((reactorDia / 2) * 1000, T_E406, T_E407, T_E408, T_E409);
    const headFRP = shellFRP * 1.2;

    const packingVolumeM3 = ((100 + T_E395) / 100) * step10 * 0.6;
    const packingHeightM = (4 * packingVolumeM3) / (Math.PI * reactorDia * reactorDia);
    const designTemperature = I_E65 + 10 + 5 + T_E401;
    const reactorPressureDropBar = Math.max(step29, 0.5) + T_E430 + T_E431 + (9810 * step27) / 100000 + T_E432;
    const reactorOutletLineSize = lineInch(step9, T_E393);

    OUT.push({
      title: "Reactor",
      cards: [
        card("Q, Total", step6.toFixed(4), "m3/hr"),
        card("Reactor MOC", I_E76),
        card("Residence time", getNum("T_E394"), "Sec"),
        card("Volume (nominal)", reactorVolumeLtrs.toFixed(4), "Ltrs"),
        card("Diameter", reactorDia, "m"),
        card("Total Height", reactorHeight, "m"),
        card("Actual Volume", reactorActualVolumeLtrs.toFixed(4), "Ltrs"),
        card("Design Pressure", reactorPressureBar.toFixed(4), "Bar"),
        card("Design Temperature", designTemperature, "°C"),
        card("Hydrotest Pressure", hydrotestPressureBar.toFixed(4), "Bar"),
        card("Shell Thickness — Option 1 (Fully FRP)", shellFRP, "mm"),
        card("Head Thickness — Option 1 (Fully FRP)", headFRP.toFixed(1), "mm"),
        card("Option 2 (MS + FRP Lining) — MS Thickness", T_E417, "mm"),
        card("Option 2 (MS + FRP Lining) — FRP Lining Thickness", T_E418, "mm"),
        card("Option 3 (MS + PTFE Lining) — MS Thickness", getNum("T_E423"), "mm"),
        card("Option 3 (MS + PTFE Lining) — PTFE Lining Thickness", getNum("T_E424"), "mm"),
        card("Packing Volume", packingVolumeM3.toFixed(4), "m3"),
        card("Packing Height", packingHeightM.toFixed(4), "m"),
        card("Reactor Pressure Drop", reactorPressureDropBar.toFixed(4), "Bar"),
        card("Reactor Dosing Point Pressure", sumpTerm.toFixed(4), "Bar"),
        card("Dosing Point Type", I_E68),
        card("Reactor Outlet Line Size", reactorOutletLineSize, "inch"),
      ],
    });

    renderOutputs(OUT);
    document.getElementById("results").classList.add("show");
    document.getElementById("results").scrollIntoView({ behavior: "smooth", block: "start" });
  } catch (error) {
    document.getElementById("errorContainer").innerHTML = `<div class="error-message">${error.message}</div>`;
  }
}

/* ---------------------------------------------------------------------
   OUTPUT RENDERING
--------------------------------------------------------------------- */
function renderOutputs(groups) {
  const container = document.getElementById("outputSections");
  container.innerHTML = groups
    .map((group, index) => {
      const cardsHtml = group.cards
        .map(
          (c) => `
        <div class="result-card">
          <div class="result-label">${c.label}</div>
          <div class="result-value${c.flag === "safe" ? " result-flag-safe" : c.flag === "warn" ? " result-flag-warn" : ""}">${c.value}${c.unit ? `<span class="result-unit">${c.unit}</span>` : ""}</div>
        </div>`,
        )
        .join("");
      return `
      <div class="section" id="out_${index}">
        <h3 class="section-title" onclick="toggleSection(this)"><span class="chevron">&#9662;</span> <span class="section-title-text">${group.title}</span><span class="count">${group.cards.length} value${group.cards.length === 1 ? "" : "s"}</span></h3>
        <div class="section-body"><div class="result-grid">${cardsHtml}</div></div>
      </div>`;
    })
    .join("");
}

document.addEventListener("DOMContentLoaded", renderInputs);
