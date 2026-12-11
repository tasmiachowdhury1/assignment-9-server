
require("dotenv").config();

const express = require("express");
const cors = require("cors");
const { ObjectId } = require("mongodb");
const { createRemoteJWKSet, jwtVerify } = require("jose");
const { connectDB, getDB } = require("./db");

const app = express();

app.use(cors());
app.use(express.json());

// Better Auth JWT configuration
const AUTH_BASE_URL = (
    process.env.AUTH_BASE_URL || "http://localhost:3000"
).replace(/\/+$/, "");

const JWKS = createRemoteJWKSet(
    new URL(`${AUTH_BASE_URL}/api/auth/jwks`)
);

// Authentication middleware
const verifyToken = async (req, res, next) => {
    try {
        const authHeader = req.headers.authorization;

        if (!authHeader || !authHeader.startsWith("Bearer ")) {
            return res.status(401).json({
                success: false,
                message: "Authentication required. Please log in.",
            });
        }

        const token = authHeader.split(" ")[1];

        const { payload } = await jwtVerify(token, JWKS, {
            issuer: AUTH_BASE_URL,
            audience: AUTH_BASE_URL,
        });

        if (!payload.id || !payload.email || !payload.role) {
            return res.status(401).json({
                success: false,
                message: "Invalid authentication token.",
            });
        }

        req.user = {
            id: payload.id,
            email: payload.email,
            role: payload.role,
        };

        next();
    } catch (error) {
        console.error("JWT Verification Error:", error.message);

        return res.status(401).json({
            success: false,
            message: "Invalid or expired token. Please log in again.",
        });
    }
};

// Customer-only middleware
const verifyCustomer = (req, res, next) => {
    if (req.user.role !== "customer") {
        return res.status(403).json({
            success: false,
            message: "Only customers can request repair services.",
        });
    }

    next();
};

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

        if (category) {
            query.category = category;
        }

        if (serviceMode) {
            query.serviceMode = serviceMode;
        }

        if (search && search.trim()) {
            const escapedSearch = search.trim().replace(
                /[.*+?^${}()|[\]\\]/g,
                "\\$&"
            );

            query.$or = [
                { title: { $regex: escapedSearch, $options: "i" } },
                { category: { $regex: escapedSearch, $options: "i" } },
                { description: { $regex: escapedSearch, $options: "i" } },
            ];
        }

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

// Create Repair Booking API
app.post(
    "/api/bookings/:serviceId",
    verifyToken,
    verifyCustomer,
    async (req, res) => {
        try {
            const db = getDB();
            const { serviceId } = req.params;

            const {
                phone,
                address,
                preferredDate,
                problemDescription,
            } = req.body;

            // Validate service ID
            if (!ObjectId.isValid(serviceId)) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid service ID.",
                });
            }

            // Validate required fields
            if (
                !phone?.trim() ||
                !address?.trim() ||
                !preferredDate ||
                !problemDescription?.trim()
            ) {
                return res.status(400).json({
                    success: false,
                    message: "Please complete all booking fields.",
                });
            }

            if (
                phone.trim().length < 7 ||
                phone.trim().length > 20 ||
                address.trim().length > 500 ||
                problemDescription.trim().length > 2000
            ) {
                return res.status(400).json({
                    success: false,
                    message: "Please check the length of your booking information.",
                });
            }

            // Validate preferred date
            const bookingDate = new Date(`${preferredDate}T00:00:00`);

            if (
                Number.isNaN(bookingDate.getTime()) ||
                bookingDate.toISOString().slice(0, 10) !== preferredDate
            ) {
                return res.status(400).json({
                    success: false,
                    message: "Please provide a valid preferred date.",
                });
            }

            const today = new Date();
            today.setHours(0, 0, 0, 0);

            if (bookingDate < today) {
                return res.status(400).json({
                    success: false,
                    message: "Preferred date cannot be in the past.",
                });
            }

            // Find approved service
            const service = await db.collection("services").findOne({
                _id: new ObjectId(serviceId),
                approvalStatus: "approved",
                isAvailable: true,
            });

            if (!service) {
                return res.status(404).json({
                    success: false,
                    message: "This service is unavailable.",
                });
            }

            // Prevent duplicate active requests for this service
            const existingBooking = await db.collection("bookings").findOne({
                serviceId: new ObjectId(serviceId),
                customerId: req.user.id,
                status: {
                    $in: ["requested", "accepted", "in_progress"],
                },
            });

            if (existingBooking) {
                return res.status(409).json({
                    success: false,
                    message: "You already have an active request for this service.",
                });
            }

            // Create booking
            const booking = {
                serviceId: new ObjectId(serviceId),
                serviceTitle: service.title,
                serviceImage: service.image,
                technicianId: service.technicianEmail,
                technicianName: service.technicianName,
                technicianEmail: service.technicianEmail,

                customerId: req.user.id,
                customerEmail: req.user.email,

                phone: phone.trim(),
                address: address.trim(),
                preferredDate,
                problemDescription: problemDescription.trim(),

                basePrice: service.basePrice,
                finalAmount: null,

                status: "requested",
                paymentStatus: "unpaid",

                createdAt: new Date(),
                updatedAt: new Date(),
            };

            const result = await db.collection("bookings").insertOne(booking);

            res.status(201).json({
                success: true,
                message: "Repair request submitted successfully!",
                data: {
                    ...booking,
                    _id: result.insertedId,
                },
            });
        } catch (error) {
            console.error("Create Booking Error:", error);

            res.status(500).json({
                success: false,
                message: "Failed to submit repair request.",
            });
        }
    }
);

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
