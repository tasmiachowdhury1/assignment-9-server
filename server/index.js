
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
    process.env.AUTH_BASE_URL || "http://localhost:3001"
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
            message: "Only customers can access this resource.",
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

// ==========================================
// GET CUSTOMER BOOKINGS
// GET /api/bookings/my
// ==========================================
app.get(
    "/api/bookings/my",
    verifyToken,
    verifyCustomer,
    async (req, res) => {
        try {
            const db = getDB();

            const bookings = await db.collection("bookings")
                .find({
                    $or: [
                        { customerId: req.user.id },
                        { customerEmail: req.user.email },
                    ],
                })
                .sort({ createdAt: -1 })
                .toArray();

            res.status(200).json({
                success: true,
                message: "Your bookings fetched successfully.",
                total: bookings.length,
                bookings,
            });
        } catch (error) {
            console.error("Get Customer Bookings Error:", error);

            res.status(500).json({
                success: false,
                message: "Could not load your bookings.",
                bookings: [],
            });
        }
    }
);

// ==========================================
// CREATE REPAIR BOOKING
// POST /api/bookings
// Also supports the older /api/bookings/:serviceId route
// ==========================================
app.post(
    ["/api/bookings", "/api/bookings/:serviceId"],
    verifyToken,
    verifyCustomer,
    async (req, res) => {
        try {
            const db = getDB();

            const serviceId =
                req.params.serviceId || req.body.serviceId;

            const {
                phone,
                address,
                preferredDate,
                problemDescription,
            } = req.body;

            // Validate service ID
            if (
                typeof serviceId !== "string" ||
                !ObjectId.isValid(serviceId)
            ) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid service ID.",
                });
            }

            // Validate required fields
            if (
                typeof phone !== "string" ||
                typeof address !== "string" ||
                typeof preferredDate !== "string" ||
                typeof problemDescription !== "string" ||
                !phone.trim() ||
                !address.trim() ||
                !preferredDate.trim() ||
                !problemDescription.trim()
            ) {
                return res.status(400).json({
                    success: false,
                    message: "Please complete all booking fields.",
                });
            }

            // Validate field lengths
            if (
                phone.trim().length < 7 ||
                phone.trim().length > 20 ||
                address.trim().length < 5 ||
                address.trim().length > 500 ||
                problemDescription.trim().length < 10 ||
                problemDescription.trim().length > 2000
            ) {
                return res.status(400).json({
                    success: false,
                    message: "Please check the length of your booking information.",
                });
            }

            // Validate preferred date (YYYY-MM-DD)
            const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(
                preferredDate
            );

            if (!dateMatch) {
                return res.status(400).json({
                    success: false,
                    message: "Please provide a valid preferred date.",
                });
            }

            const [, year, month, day] = dateMatch;

            const bookingDate = new Date(
                Date.UTC(
                    Number(year),
                    Number(month) - 1,
                    Number(day)
                )
            );

            // Check whether the calendar date actually exists
            if (
                Number.isNaN(bookingDate.getTime()) ||
                bookingDate.toISOString().slice(0, 10) !== preferredDate
            ) {
                return res.status(400).json({
                    success: false,
                    message: "Please provide a valid preferred date.",
                });
            }

            // Get today's date in Bangladesh time
            const today = new Intl.DateTimeFormat("en-CA", {
                timeZone: "Asia/Dhaka",
                year: "numeric",
                month: "2-digit",
                day: "2-digit",
            }).format(new Date());

            if (preferredDate < today) {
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

            // Prevent duplicate active requests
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
                serviceImage: service.image || service.imageUrl || "",

                technicianId: service.technicianEmail || "",
                technicianName: service.technicianName || "",
                technicianEmail: service.technicianEmail || "",

                customerId: req.user.id,
                customerEmail: req.user.email,

                phone: phone.trim(),
                address: address.trim(),
                preferredDate,
                problemDescription: problemDescription.trim(),

                basePrice: Number(service.basePrice) || 0,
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

// ==========================================
// START SERVER
// ==========================================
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
