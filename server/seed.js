
require("dotenv").config();

const { connectDB, getDB } = require("./db");

const services = [
    {
        name: "Smartphone Repair",
        category: "Smartphone",
        description: "Screen replacement, battery replacement, charging port repair and software troubleshooting.",
        startingPrice: 500,
        estimatedTime: "1-3 hours",
        isActive: true,
    },
    {
        name: "Laptop & PC Repair",
        category: "Computer",
        description: "Laptop hardware repair, keyboard replacement, Windows installation and virus removal.",
        startingPrice: 800,
        estimatedTime: "2-5 hours",
        isActive: true,
    },
    {
        name: "AC Servicing",
        category: "Air Conditioner",
        description: "AC cleaning, gas refilling, installation and cooling problem solutions.",
        startingPrice: 1000,
        estimatedTime: "1-2 hours",
        isActive: true,
    },
    {
        name: "Refrigerator Repair",
        category: "Refrigerator",
        description: "Cooling problems, compressor repair and refrigerator maintenance.",
        startingPrice: 700,
        estimatedTime: "2-4 hours",
        isActive: true,
    },
    {
        name: "TV Repair",
        category: "Television",
        description: "TV display problems, sound issues and motherboard repair.",
        startingPrice: 600,
        estimatedTime: "2-4 hours",
        isActive: true,
    },
    {
        name: "Washing Machine Repair",
        category: "Washing Machine",
        description: "Drum problems, water leakage, motor repair and maintenance.",
        startingPrice: 700,
        estimatedTime: "2-3 hours",
        isActive: true,
    },
    {
        name: "Electrical Services",
        category: "Electrical",
        description: "Home wiring, switch replacement, socket repair and electrical troubleshooting.",
        startingPrice: 500,
        estimatedTime: "1-3 hours",
        isActive: true,
    },
];

const seedServices = async () => {
    try {
        await connectDB();

        const db = getDB();

        const result = await db
            .collection("services")
            .insertMany(services);

        console.log(`${result.insertedCount} services inserted successfully!`);

        process.exit(0);
    } catch (error) {
        console.error("Error inserting services:", error);
        process.exit(1);
    }
};

seedServices();
