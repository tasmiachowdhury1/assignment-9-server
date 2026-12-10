
require("dotenv").config();

const { connectDB, getDB } = require("./db");

const services = [
    {
        title: "Smartphone Screen Replacement",
        category: "Smartphone",
        description: "Professional replacement of cracked or damaged smartphone screens with quality testing.",
        image: "https://images.unsplash.com/photo-1511707171634-5f897ff02aa9?w=800",
        basePrice: 45,
        estimatedDuration: "1-2 hours",
        serviceMode: "Shop Drop-off",
        serviceArea: "Agrabad, Chattogram",
        technicianName: "Rahim Ahmed",
        technicianEmail: "rahim@fixmate.demo",
        approvalStatus: "approved",
        isAvailable: true,
        createdAt: new Date()
    },
    {
        title: "Smartphone Battery Replacement",
        category: "Smartphone",
        description: "Replace weak or damaged smartphone batteries to restore battery performance.",
        image: "https://images.unsplash.com/photo-1598327105666-5b89351aff97?w=800",
        basePrice: 35,
        estimatedDuration: "1 hour",
        serviceMode: "Shop Drop-off",
        serviceArea: "GEC, Chattogram",
        technicianName: "Rahim Ahmed",
        technicianEmail: "rahim@fixmate.demo",
        approvalStatus: "approved",
        isAvailable: true,
        createdAt: new Date()
    },
    {
        title: "Laptop Keyboard Repair",
        category: "Laptop & PC",
        description: "Repair or replace damaged laptop keyboards and fix unresponsive keys.",
        image: "https://images.unsplash.com/photo-1496181133206-80ce9b88a853?w=800",
        basePrice: 55,
        estimatedDuration: "2-3 hours",
        serviceMode: "Shop Drop-off",
        serviceArea: "Agrabad, Chattogram",
        technicianName: "Rahim Ahmed",
        technicianEmail: "rahim@fixmate.demo",
        approvalStatus: "approved",
        isAvailable: true,
        createdAt: new Date()
    },
    {
        title: "Laptop RAM & SSD Upgrade",
        category: "Laptop & PC",
        description: "Upgrade laptop memory and storage to improve speed and overall performance.",
        image: "https://images.unsplash.com/photo-1588872657578-7efd1f1555ed?w=800",
        basePrice: 40,
        estimatedDuration: "1-2 hours",
        serviceMode: "Shop Drop-off",
        serviceArea: "GEC, Chattogram",
        technicianName: "Karim Hasan",
        technicianEmail: "karim@fixmate.demo",
        approvalStatus: "approved",
        isAvailable: true,
        createdAt: new Date()
    },
    {
        title: "AC Cleaning & Servicing",
        category: "AC",
        description: "Complete air conditioner cleaning, filter washing and cooling performance inspection.",
        image: "https://images.unsplash.com/photo-1631545806609-5c6c2e9e9e4b?w=800",
        basePrice: 50,
        estimatedDuration: "1-2 hours",
        serviceMode: "Home Visit",
        serviceArea: "Agrabad, Chattogram",
        technicianName: "Karim Hasan",
        technicianEmail: "karim@fixmate.demo",
        approvalStatus: "approved",
        isAvailable: true,
        createdAt: new Date()
    },
    {
        title: "AC Gas Refill",
        category: "AC",
        description: "Air conditioner gas checking and refilling to restore proper cooling.",
        image: "https://images.unsplash.com/photo-1621905251189-08b45d6a269e?w=800",
        basePrice: 75,
        estimatedDuration: "1-2 hours",
        serviceMode: "Home Visit",
        serviceArea: "GEC, Chattogram",
        technicianName: "Karim Hasan",
        technicianEmail: "karim@fixmate.demo",
        approvalStatus: "approved",
        isAvailable: true,
        createdAt: new Date()
    },
    {
        title: "Refrigerator Cooling Repair",
        category: "Refrigerator",
        description: "Diagnose and repair refrigerator cooling problems and temperature issues.",
        image: "https://images.unsplash.com/photo-1571175443880-49e1d25b2bc5?w=800",
        basePrice: 60,
        estimatedDuration: "2-3 hours",
        serviceMode: "Home Visit",
        serviceArea: "Agrabad, Chattogram",
        technicianName: "Rahim Ahmed",
        technicianEmail: "rahim@fixmate.demo",
        approvalStatus: "approved",
        isAvailable: true,
        createdAt: new Date()
    },
    {
        title: "Refrigerator Compressor Repair",
        category: "Refrigerator",
        description: "Inspect and repair refrigerator compressor problems and related cooling faults.",
        image: "https://images.unsplash.com/photo-1584568694244-14fbdf83bd30?w=800",
        basePrice: 100,
        estimatedDuration: "3-4 hours",
        serviceMode: "Home Visit",
        serviceArea: "GEC, Chattogram",
        technicianName: "Karim Hasan",
        technicianEmail: "karim@fixmate.demo",
        approvalStatus: "approved",
        isAvailable: true,
        createdAt: new Date()
    },
    {
        title: "LED TV Display Repair",
        category: "TV",
        description: "Diagnose and repair LED television display, picture and screen problems.",
        image: "https://images.unsplash.com/photo-1593359677879-a4bb92f829d1?w=800",
        basePrice: 65,
        estimatedDuration: "2-4 hours",
        serviceMode: "Shop Drop-off",
        serviceArea: "Agrabad, Chattogram",
        technicianName: "Rahim Ahmed",
        technicianEmail: "rahim@fixmate.demo",
        approvalStatus: "approved",
        isAvailable: true,
        createdAt: new Date()
    },
    {
        title: "Washing Machine Repair",
        category: "Washing Machine",
        description: "Fix washing machine water leakage, drum problems and washing cycle issues.",
        image: "https://images.unsplash.com/photo-1626806787461-102c1bfaaea1?w=800",
        basePrice: 55,
        estimatedDuration: "2-3 hours",
        serviceMode: "Home Visit",
        serviceArea: "GEC, Chattogram",
        technicianName: "Karim Hasan",
        technicianEmail: "karim@fixmate.demo",
        approvalStatus: "approved",
        isAvailable: true,
        createdAt: new Date()
    },
    {
        title: "Washing Machine Motor Repair",
        category: "Washing Machine",
        description: "Diagnose and repair washing machine motor and spinning problems.",
        image: "https://images.unsplash.com/photo-1582735689369-4fe89db7114c?w=800",
        basePrice: 85,
        estimatedDuration: "2-4 hours",
        serviceMode: "Home Visit",
        serviceArea: "Agrabad, Chattogram",
        technicianName: "Karim Hasan",
        technicianEmail: "karim@fixmate.demo",
        approvalStatus: "approved",
        isAvailable: true,
        createdAt: new Date()
    },
    {
        title: "Home Electrical Wiring Repair",
        category: "Electrical",
        description: "Professional home electrical wiring, socket, switch and connection repairs.",
        image: "https://images.unsplash.com/photo-1621905251918-48416bd8575a?w=800",
        basePrice: 45,
        estimatedDuration: "1-3 hours",
        serviceMode: "Home Visit",
        serviceArea: "Agrabad, Chattogram",
        technicianName: "Rahim Ahmed",
        technicianEmail: "rahim@fixmate.demo",
        approvalStatus: "approved",
        isAvailable: true,
        createdAt: new Date()
    }
];

const seedServices = async () => {
    try {
        await connectDB();

        const db = getDB();

        const operations = services.map((service) => ({
            updateOne: {
                filter: { title: service.title },
                update: { $setOnInsert: service },
                upsert: true
            }
        }));

        const result = await db.collection("services").bulkWrite(operations);

        console.log(`${result.upsertedCount} new services inserted!`);
        console.log(`${result.matchedCount} existing services already found.`);

        process.exit(0);
    } catch (error) {
        console.error("Error inserting services:", error);
        process.exit(1);
    }
};

seedServices();
