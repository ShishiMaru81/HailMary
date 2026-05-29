require("dotenv").config({ path: process.env.DOTENV_CONFIG_PATH });
const { connectDb } = require("../api/src/lib/db");
const HospitalTest = require("../api/src/models/HospitalTest");

async function main() {
  await connectDb();

  const data = [
    // Square Hospital, Panthapath (Dhaka)
    { hospitalName: "Square Hospital", hospitalType: "private", district: "Dhaka", address: "Panthapath, Dhaka", serviceType: "test", testName: "CBC", priceBDT: 900, available: true },
    { hospitalName: "Square Hospital", hospitalType: "private", district: "Dhaka", address: "Panthapath, Dhaka", serviceType: "test", testName: "Thyroid Profile", priceBDT: 2500, available: true },
    { hospitalName: "Square Hospital", hospitalType: "private", district: "Dhaka", address: "Panthapath, Dhaka", serviceType: "test", testName: "Blood Sugar (Fasting)", priceBDT: 250, available: true },
    { hospitalName: "Square Hospital", hospitalType: "private", district: "Dhaka", address: "Panthapath, Dhaka", serviceType: "treatment", testName: "General Consultation", priceBDT: 1200, available: true },

    // Continental Hospital, Bashundhara (Dhaka)
    { hospitalName: "Continental Hospital", hospitalType: "private", district: "Dhaka", address: "Bashundhara, Dhaka", serviceType: "test", testName: "CBC", priceBDT: 800, available: true },
    { hospitalName: "Continental Hospital", hospitalType: "private", district: "Dhaka", address: "Bashundhara, Dhaka", serviceType: "test", testName: "Lipid Profile", priceBDT: 1800, available: true },
    { hospitalName: "Continental Hospital", hospitalType: "private", district: "Dhaka", address: "Bashundhara, Dhaka", serviceType: "treatment", testName: "Doctor Visit (OPD)", priceBDT: 800, available: true },

    // Ibn Sina
    { hospitalName: "Ibn Sina Diagnostic", hospitalType: "private", district: "Dhaka", address: "Dhaka", serviceType: "test", testName: "CBC", priceBDT: 650, available: true },
    { hospitalName: "Ibn Sina Diagnostic", hospitalType: "private", district: "Dhaka", address: "Dhaka", serviceType: "test", testName: "Blood Sugar (Random)", priceBDT: 200, available: true },

    // Popular Diagnostic
    { hospitalName: "Popular Diagnostic Centre", hospitalType: "private", district: "Dhaka", address: "Dhanmondi, Dhaka", serviceType: "test", testName: "CBC", priceBDT: 600, available: true },
    { hospitalName: "Popular Diagnostic Centre", hospitalType: "private", district: "Dhaka", address: "Dhanmondi, Dhaka", serviceType: "test", testName: "Thyroid Profile", priceBDT: 2200, available: true },

    // Lab Aid
    { hospitalName: "LabAid Diagnostic", hospitalType: "private", district: "Dhaka", address: "Dhaka", serviceType: "test", testName: "CBC", priceBDT: 700, available: true },
    { hospitalName: "LabAid Diagnostic", hospitalType: "private", district: "Dhaka", address: "Dhaka", serviceType: "test", testName: "HbA1c", priceBDT: 1200, available: true }
  ];

  await HospitalTest.deleteMany({ hospitalName: { $in: [...new Set(data.map((d) => d.hospitalName))] } });
  await HospitalTest.insertMany(data.map((d) => ({ ...d, approved: true })));

  // eslint-disable-next-line no-console
  console.log("Seed complete:", data.length, "hospital test rows inserted");
  process.exit(0);
}

main().catch((err) => {
  // eslint-disable-next-line no-console
  console.error(err);
  process.exit(1);
});
