
require("dotenv").config();

const { connectDB, getDB } = require("./db");

const services = [
    {
        title: "Smartphone Screen Replacement",
        category: "Smartphone",
        description: "Professional replacement of cracked or damaged smartphone screens with quality testing.",
        image: "https://images.unsplash.com/photo-1758186378952-68ac2d1c8d39?q=80&w=1632&auto=format&fit=crop&ixlib=rb-4.1.0",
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
        image: "https://images.unsplash.com/photo-1639776739505-1e55563c9938?q=80&w=1632&auto=format&fit=crop&ixlib=rb-4.1.0",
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
        image: "https://plus.unsplash.com/premium_photo-1681566925246-cc584a44d7fe?q=80&w=1170&auto=format&fit=crop",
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
        image: "https://plus.unsplash.com/premium_photo-1663013244412-1153aabaa1bc?q=80&w=1170&auto=format&fit=crop",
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
        image: "https://plus.unsplash.com/premium_photo-1682126012378-859ca7a9f4cf?q=80&w=1170&auto=format&fit=crop",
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
        image: "https://plus.unsplash.com/premium_photo-1683134512538-7b390d0adc9e?q=80&w=1171&auto=format&fit=crop",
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
        image: "https://images.unsplash.com/photo-1721613877687-c9099b698faa?q=80&w=1170&auto=format&fit=crop",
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
        image: "https://plus.unsplash.com/premium_photo-1770645846235-019abc71f540?q=80&w=1171&auto=format&fit=crop",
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
        image: "https://images.unsplash.com/photo-1764705637770-9fc400e090cb?q=80&w=1170&auto=format&fit=crop",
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
        image: "https://plus.unsplash.com/premium_photo-1661342474567-f84bb6959d9f?q=80&w=1169&auto=format&fit=crop",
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
        image: "https://plus.unsplash.com/premium_photo-1661908782924-de673a5c6988?q=80&w=1170&auto=format&fit=crop",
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

        const operations = services.map((service) => {
            const { createdAt, ...updatedFields } = service;

            return {
                updateOne: {
                    filter: { title: service.title },
                    update: {
                        $set: updatedFields,
                        $setOnInsert: { createdAt }
                    },
                    upsert: true
                }
            };
        });

        const result = await db
            .collection("services")
            .bulkWrite(operations);

        console.log(`${result.upsertedCount} new services inserted!`);
        console.log(`${result.modifiedCount} existing services updated!`);
        console.log(`${result.matchedCount} services matched.`);
        console.log("Seeding completed successfully!");

        process.exit(0);
    } catch (error) {
        console.error("Error inserting services:", error);
        process.exit(1);
    }
};

seedServices();
