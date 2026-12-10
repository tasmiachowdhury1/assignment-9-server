require("dotenv").config();

const express = require("express");
const cors = require("cors");
const { ObjectId } = require("mongodb");
const { connectDB, getDB } = require("./db");

const app = express();

app.use(cors());
app.use(express.json());

// Home route
app.get("/", (req, res) => {
    res.send("FixMate API is running!");
});

// Featured Services API
app.get("/api/services/featured", async (req, res) => {
    try {
        const db = getDB();

        const services = await db.collection("services")
            .find({
                approvalStatus: "approved",
                isAvailable: true,
            })
            .sort({ createdAt: -1 })
            .limit(6)
            .toArray();

        res.status(200).json({
            success: true,
            message: "Featured services fetched successfully",
            data: services,
        });
    } catch (error) {
        console.error("Featured Services Error:", error);
        res.status(500).json({
            success: false,
            message: "Failed to fetch featured services",
            data: [],
        });
    }
});

// Get All Services with Search, Filters and Sorting
app.get("/api/services", async (req, res) => {
    try {
        const db = getDB();
        const { search, category, serviceMode, sort } = req.query;

        const query = {
            approvalStatus: "approved",
            isAvailable: true,
        };

        // Category filter
        if (category) {
            query.category = category;
        }

        // Service mode filter
        if (serviceMode) {
            query.serviceMode = serviceMode;
        }

        // Search by title, category or description
        if (search && search.trim()) {
            const escapedSearch = search.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

            query.$or = [
                { title: { $regex: escapedSearch, $options: "i" } },
                { category: { $regex: escapedSearch, $options: "i" } },
                { description: { $regex: escapedSearch, $options: "i" } },
            ];
        }

        // Sorting
        let sortOption = { createdAt: -1 };

        if (sort === "price-low") {
            sortOption = { basePrice: 1 };
        } else if (sort === "price-high") {
            sortOption = { basePrice: -1 };
        }

        const services = await db.collection("services")
            .find(query)
            .sort(sortOption)
            .toArray();

        res.status(200).json({
            success: true,
            message: "Services fetched successfully",
            total: services.length,
            data: services,
        });
    } catch (error) {
        console.error("Services Error:", error);
        res.status(500).json({
            success: false,
            message: "Failed to fetch services",
            data: [],
        });
    }
});

// Get Single Service API
app.get("/api/services/:id", async (req, res) => {
    try {
        const { id } = req.params;
        const db = getDB();

        if (!ObjectId.isValid(id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid service ID",
            });
        }

        const service = await db.collection("services").findOne({
            _id: new ObjectId(id),
            approvalStatus: "approved",
            isAvailable: true,
        });

        if (!service) {
            return res.status(404).json({
                success: false,
                message: "Service not found",
            });
        }

        res.status(200).json({
            success: true,
            message: "Service fetched successfully",
            data: service,
        });
    } catch (error) {
        console.error("Single Service Error:", error);
        res.status(500).json({
            success: false,
            message: "Failed to fetch service",
        });
    }
});

// Start Server
const PORT = process.env.PORT || 5000;

const startServer = async () => {
    try {
        await connectDB();

        app.listen(PORT, () => {
            console.log(`FixMate server running on port ${PORT}`);
        });
    } catch (error) {
        console.error("Server startup failed:", error);
        process.exit(1);
    }
};

startServer();