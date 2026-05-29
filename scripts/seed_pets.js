require("dotenv").config({ path: process.env.DOTENV_CONFIG_PATH });
const fs = require("fs");
const path = require("path");

const { connectDb } = require("../api/src/lib/db");
const { uploadBuffer } = require("../api/src/lib/gridfs");
const User = require("../api/src/models/User");
const PetAdoption = require("../api/src/models/PetAdoption");

async function uploadImage(relPath) {
  const abs = path.join(__dirname, "..", relPath);
  const buffer = fs.readFileSync(abs);
  const filename = path.basename(abs);
  const file = await uploadBuffer({ buffer, filename, contentType: "image/jpeg" });
  return file._id;
}

async function main() {
  await connectDb();

  const adminEmail = process.env.ADMIN_EMAIL || "admin@shushthoai.com";
  const admin = await User.findOne({ email: adminEmail });
  if (!admin) throw new Error(`Admin user not found (${adminEmail}). Create admin first.`);

  const entries = [
    {
      petType: "Dog",
      ageMonths: 4,
      breed: "Mixed-breed puppy",
      district: "Dhaka",
      locationDetails: "Panthapath",
      vaccinated: true,
      healthStatus: "Healthy and playful",
      reasonForAdoption: "Rescued puppy looking for a loving home.",
      contact: "01XXXXXXXXX",
      imageRel: "assets/seed/pets/puppy1.jpg"
    },
    {
      petType: "Cat",
      ageMonths: 10,
      breed: "Orange tabby",
      district: "Dhaka",
      locationDetails: "Dhanmondi",
      vaccinated: true,
      healthStatus: "Healthy, litter-trained",
      reasonForAdoption: "Owner relocating; needs a safe new home.",
      contact: "01XXXXXXXXX",
      imageRel: "assets/seed/pets/cat1.jpg"
    },
    {
      petType: "Bird",
      ageMonths: 12,
      breed: "Budgerigar (Parakeet)",
      district: "Dhaka",
      locationDetails: "Mirpur",
      vaccinated: false,
      healthStatus: "Active and tame",
      reasonForAdoption: "Looking for someone who can spend more time daily.",
      contact: "01XXXXXXXXX",
      imageRel: "assets/seed/pets/bird1.jpg"
    },
    {
      petType: "Rabbit",
      ageMonths: 6,
      breed: "White rabbit",
      district: "Dhaka",
      locationDetails: "Uttara",
      vaccinated: false,
      healthStatus: "Healthy",
      reasonForAdoption: "Family can’t keep pets anymore.",
      contact: "01XXXXXXXXX",
      imageRel: "assets/seed/pets/rabbit1.jpg"
    }
  ];

  // remove existing seed posts by this admin (best-effort)
  await PetAdoption.deleteMany({ posterUserId: admin._id, breed: { $in: entries.map((e) => e.breed) } });

  let insertedCount = 0;
  for (const e of entries) {
    const photoFileId = await uploadImage(e.imageRel);
    await PetAdoption.create({
      posterUserId: admin._id,
      petType: e.petType,
      ageMonths: e.ageMonths,
      breed: e.breed,
      district: e.district,
      locationDetails: e.locationDetails,
      vaccinated: e.vaccinated,
      healthStatus: e.healthStatus,
      reasonForAdoption: e.reasonForAdoption,
      photoFileId,
      contact: e.contact,
      status: "available"
    });
    insertedCount++;
  }

  // eslint-disable-next-line no-console
  console.log(`Seed pets complete: ${insertedCount} pet adoption posts inserted`);
  process.exit(0);
}

main().catch((err) => {
  // eslint-disable-next-line no-console
  console.error(err);
  process.exit(1);
});

