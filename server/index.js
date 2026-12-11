
require("dotenv").config();

const express = require("express");
const cors = require("cors");
const { ObjectId } = require("mongodb");
const { createRemoteJWKSet, jwtVerify } = require("jose");
const { connectDB, getDB } = require("./db");

const app = express();

app.use(cors());
app.use(express.json());

// ==========================================
// BETTER AUTH JWT CONFIGURATION
// ==========================================

const AUTH_BASE_URL = (
    process.env.AUTH_BASE_URL || "http://localhost:3001"
).replace(/\/+$/, "");

const JWKS = createRemoteJWKSet(
    new URL(`${AUTH_BASE_URL}/api/auth/jwks`)
);

// ==========================================
// AUTHENTICATION MIDDLEWARE
// ==========================================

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
            name: payload.name || payload.email,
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

const verifyCustomer = (req, res, next) => {
    if (req.user.role !== "customer") {
        return res.status(403).json({
            success: false,
            message: "Only customers can access this resource.",
        });
    }

    next();
};

const verifyTechnician = (req, res, next) => {
    if (req.user.role !== "technician") {
        return res.status(403).json({
            success: false,
            message: "Only technicians can access this resource.",
        });
    }

    next();
};

// ==========================================
// HOME ROUTE
// ==========================================

app.get("/", (req, res) => {
    res.status(200).json({
        success: true,
        message: "FixMate API is running!",
    });
});

// ==========================================
// FEATURED SERVICES
// GET /api/services/featured
// ==========================================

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
            message: "Featured services fetched successfully.",
            data: services,
        });
    } catch (error) {
        console.error("Featured Services Error:", error);

        res.status(500).json({
            success: false,
            message: "Failed to fetch featured services.",
            data: [],
        });
    }
});

// ==========================================
// GET TECHNICIAN'S OWN SERVICES
// GET /api/services/mine
// IMPORTANT: Keep this before /api/services/:id
// ==========================================

app.get(
    "/api/services/mine",
    verifyToken,
    verifyTechnician,
    async (req, res) => {
        try {
            const db = getDB();

            const services = await db.collection("services")
                .find({
                    technicianEmail: req.user.email,
                })
                .sort({ createdAt: -1 })
                .toArray();

            res.status(200).json({
                success: true,
                total: services.length,
                data: services,
            });
        } catch (error) {
            console.error("My Services Error:", error);

            res.status(500).json({
                success: false,
                message: "Could not load your services.",
                data: [],
            });
        }
    }
);

// ==========================================
// ADD A SERVICE
// POST /api/services
// ==========================================

app.post(
    "/api/services",
    verifyToken,
    verifyTechnician,
    async (req, res) => {
        try {
            const db = getDB();

            const {
                title,
                category,
                description,
                basePrice,
                estimatedDuration,
                serviceMode,
                serviceArea,
                image,
                imageUrl,
            } = req.body;

            if (
                !title ||
                !category ||
                !description ||
                !estimatedDuration ||
                !serviceMode ||
                !serviceArea
            ) {
                return res.status(400).json({
                    success: false,
                    message: "Please complete all required service fields.",
                });
            }

            const price = Number(basePrice);

            if (!Number.isFinite(price) || price <= 0) {
                return res.status(400).json({
                    success: false,
                    message: "Please provide a valid service price.",
                });
            }

            const serviceImage = image || imageUrl || "";

            const service = {
                title: String(title).trim(),
                category: String(category).trim(),
                description: String(description).trim(),
                basePrice: price,
                estimatedDuration: String(estimatedDuration).trim(),
                serviceMode: String(serviceMode).trim(),
                serviceArea: String(serviceArea).trim(),
                image: serviceImage,

                technicianId: req.user.id,
                technicianName: req.user.name,
                technicianEmail: req.user.email,

                approvalStatus: "pending",
                isAvailable: true,

                createdAt: new Date(),
                updatedAt: new Date(),
            };

            const result = await db.collection("services").insertOne(service);

            res.status(201).json({
                success: true,
                message: "Service submitted for admin approval.",
                data: {
                    ...service,
                    _id: result.insertedId,
                },
            });
        } catch (error) {
            console.error("Add Service Error:", error);

            res.status(500).json({
                success: false,
                message: "Failed to add service.",
            });
        }
    }
);

// ==========================================
// GET ALL APPROVED SERVICES
// GET /api/services
// ==========================================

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
            total: services.length,
            data: services,
        });
    } catch (error) {
        console.error("Services Error:", error);

        res.status(500).json({
            success: false,
            message: "Failed to fetch services.",
            data: [],
        });
    }
});

// ==========================================
// EDIT OR UPDATE A SERVICE
// PATCH /api/services/:id
// ==========================================

app.patch(
    "/api/services/:id",
    verifyToken,
    verifyTechnician,
    async (req, res) => {
        try {
            const db = getDB();
            const { id } = req.params;

            if (!ObjectId.isValid(id)) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid service ID.",
                });
            }

            const servicesCollection = db.collection("services");

            const service = await servicesCollection.findOne({
                _id: new ObjectId(id),
                technicianEmail: req.user.email,
            });

            if (!service) {
                return res.status(404).json({
                    success: false,
                    message: "Service not found or you do not own it.",
                });
            }

            const allowedFields = [
                "title",
                "category",
                "description",
                "basePrice",
                "estimatedDuration",
                "serviceMode",
                "serviceArea",
                "image",
                "imageUrl",
                "isAvailable",
            ];

            const updates = {};

            for (const field of allowedFields) {
                if (req.body[field] !== undefined) {
                    if (field === "imageUrl") {
                        updates.image = req.body[field];
                    } else {
                        updates[field] = req.body[field];
                    }
                }
            }

            if (Object.keys(updates).length === 0) {
                return res.status(400).json({
                    success: false,
                    message: "No valid changes provided.",
                });
            }

            if (updates.basePrice !== undefined) {
                updates.basePrice = Number(updates.basePrice);

                if (
                    !Number.isFinite(updates.basePrice) ||
                    updates.basePrice <= 0
                ) {
                    return res.status(400).json({
                        success: false,
                        message: "Please provide a valid service price.",
                    });
                }
            }

            if (
                updates.isAvailable !== undefined &&
                typeof updates.isAvailable !== "boolean"
            ) {
                return res.status(400).json({
                    success: false,
                    message: "Availability must be true or false.",
                });
            }

            const detailFields = [
                "title",
                "category",
                "description",
                "basePrice",
                "estimatedDuration",
                "serviceMode",
                "serviceArea",
                "image",
            ];

            const detailsChanged = detailFields.some(
                (field) => updates[field] !== undefined
            );

            // Editing service details requires admin approval again.
            // Changing availability alone does not reset approval.
            if (detailsChanged) {
                updates.approvalStatus = "pending";
            }

            updates.updatedAt = new Date();

            await servicesCollection.updateOne(
                {
                    _id: new ObjectId(id),
                    technicianEmail: req.user.email,
                },
                { $set: updates }
            );

            const updatedService = await servicesCollection.findOne({
                _id: new ObjectId(id),
            });

            res.status(200).json({
                success: true,
                message: detailsChanged
                    ? "Service updated and sent for admin approval."
                    : "Service availability updated.",
                data: updatedService,
            });
        } catch (error) {
            console.error("Update Service Error:", error);

            res.status(500).json({
                success: false,
                message: "Failed to update service.",
            });
        }
    }
);

// ==========================================
// DELETE A SERVICE
// DELETE /api/services/:id
// ==========================================

app.delete(
    "/api/services/:id",
    verifyToken,
    verifyTechnician,
    async (req, res) => {
        try {
            const db = getDB();
            const { id } = req.params;

            if (!ObjectId.isValid(id)) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid service ID.",
                });
            }

            const result = await db.collection("services").deleteOne({
                _id: new ObjectId(id),
                technicianEmail: req.user.email,
            });

            if (result.deletedCount === 0) {
                return res.status(404).json({
                    success: false,
                    message: "Service not found or you do not own it.",
                });
            }

            res.status(200).json({
                success: true,
                message: "Service deleted successfully.",
            });
        } catch (error) {
            console.error("Delete Service Error:", error);

            res.status(500).json({
                success: false,
                message: "Failed to delete service.",
            });
        }
    }
);

// ==========================================
// GET SINGLE APPROVED SERVICE
// GET /api/services/:id
// ==========================================

app.get("/api/services/:id", async (req, res) => {
    try {
        const { id } = req.params;
        const db = getDB();

        if (!ObjectId.isValid(id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid service ID.",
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
                message: "Service not found.",
            });
        }

        res.status(200).json({
            success: true,
            data: service,
        });
    } catch (error) {
        console.error("Single Service Error:", error);

        res.status(500).json({
            success: false,
            message: "Failed to fetch service.",
        });
    }
});

// ==========================================
// GET CUSTOMER BOOKINGS
// GET /api/bookings/my
// GET /api/bookings/my-bookings
// ==========================================

const getCustomerBookings = async (req, res) => {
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
            data: bookings,
        });
    } catch (error) {
        console.error("Get Customer Bookings Error:", error);

        res.status(500).json({
            success: false,
            message: "Could not load your bookings.",
            bookings: [],
            data: [],
        });
    }
};

app.get(
    ["/api/bookings/my", "/api/bookings/my-bookings"],
    verifyToken,
    verifyCustomer,
    getCustomerBookings
);

// ==========================================
// GET TECHNICIAN'S BOOKINGS
// GET /api/bookings/technician
// ==========================================

app.get(
    "/api/bookings/technician",
    verifyToken,
    verifyTechnician,
    async (req, res) => {
        try {
            const db = getDB();

            const bookings = await db.collection("bookings")
                .find({
                    $or: [
                        { technicianEmail: req.user.email },
                        { technicianId: req.user.id },
                    ],
                })
                .sort({ createdAt: -1 })
                .toArray();

            res.status(200).json({
                success: true,
                message: "Technician bookings fetched successfully.",
                total: bookings.length,
                data: bookings,
            });
        } catch (error) {
            console.error("Get Technician Bookings Error:", error);

            res.status(500).json({
                success: false,
                message: "Could not load technician bookings.",
                data: [],
            });
        }
    }
);

// ==========================================
// CREATE REPAIR BOOKING
// POST /api/bookings
// POST /api/bookings/:serviceId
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

            if (
                typeof serviceId !== "string" ||
                !ObjectId.isValid(serviceId)
            ) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid service ID.",
                });
            }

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

            if (
                Number.isNaN(bookingDate.getTime()) ||
                bookingDate.toISOString().slice(0, 10) !== preferredDate
            ) {
                return res.status(400).json({
                    success: false,
                    message: "Please provide a valid preferred date.",
                });
            }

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

            const existingBooking = await db.collection("bookings").findOne({
                serviceId: new ObjectId(serviceId),
                customerId: req.user.id,
                status: {
                    $in: [
                        "requested",
                        "accepted",
                        "in-progress",
                    ],
                },
            });

            if (existingBooking) {
                return res.status(409).json({
                    success: false,
                    message: "You already have an active request for this service.",
                });
            }

            const booking = {
                serviceId: new ObjectId(serviceId),

                serviceTitle: service.title,
                serviceImage: service.image || service.imageUrl || "",

                technicianId: service.technicianId || "",
                technicianName: service.technicianName || service.technicianEmail || "",
                technicianEmail: service.technicianEmail || "",

                customerId: req.user.id,
                customerName: req.user.name,
                customerEmail: req.user.email,

                phone: phone.trim(),
                customerPhone: phone.trim(),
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
// UPDATE BOOKING STATUS
// PATCH /api/bookings/:id/status
// TECHNICIAN ONLY
// ==========================================

app.patch(
    "/api/bookings/:id/status",
    verifyToken,
    verifyTechnician,
    async (req, res) => {
        try {
            const db = getDB();
            const { id } = req.params;
            const { status, finalAmount } = req.body;

            if (!ObjectId.isValid(id)) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid booking ID.",
                });
            }

            const bookingsCollection = db.collection("bookings");

            const booking = await bookingsCollection.findOne({
                _id: new ObjectId(id),
                $or: [
                    { technicianEmail: req.user.email },
                    { technicianId: req.user.id },
                ],
            });

            if (!booking) {
                return res.status(404).json({
                    success: false,
                    message: "Booking not found or you do not own it.",
                });
            }

            const allowedTransitions = {
                requested: ["accepted", "rejected"],
                accepted: ["in-progress"],
                "in-progress": ["completed"],
            };

            if (
                !allowedTransitions[booking.status] ||
                !allowedTransitions[booking.status].includes(status)
            ) {
                return res.status(400).json({
                    success: false,
                    message: `Cannot change booking from ${booking.status} to ${status}.`,
                });
            }

            const updates = {
                status,
                updatedAt: new Date(),
            };

            if (status === "completed") {
                const amount = Number(finalAmount);

                if (!Number.isFinite(amount) || amount <= 0) {
                    return res.status(400).json({
                        success: false,
                        message: "A valid final amount greater than zero is required.",
                    });
                }

                updates.finalAmount = amount;
                updates.completedAt = new Date();
            }

            await bookingsCollection.updateOne(
                {
                    _id: new ObjectId(id),
                    status: booking.status,
                    $or: [
                        { technicianEmail: req.user.email },
                        { technicianId: req.user.id },
                    ],
                },
                { $set: updates }
            );

            const updatedBooking = await bookingsCollection.findOne({
                _id: new ObjectId(id),
            });

            res.status(200).json({
                success: true,
                message: `Booking ${status} successfully.`,
                data: updatedBooking,
            });
        } catch (error) {
            console.error("Update Booking Status Error:", error);

            res.status(500).json({
                success: false,
                message: "Failed to update booking status.",
            });
        }
    }
);

// ==========================================
// GET CUSTOMER PAYMENT HISTORY
// GET /api/payments/my
// ==========================================

app.get(
    "/api/payments/my",
    verifyToken,
    verifyCustomer,
    async (req, res) => {
        try {
            const db = getDB();

            const payments = await db.collection("payments")
                .find({
                    $or: [
                        { customerId: req.user.id },
                        { customerEmail: req.user.email },
                    ],
                    paymentStatus: "paid",
                })
                .sort({ paidAt: -1 })
                .toArray();

            res.status(200).json({
                success: true,
                message: "Payment history fetched successfully.",
                total: payments.length,
                data: payments,
            });
        } catch (error) {
            console.error("Get Customer Payments Error:", error);

            res.status(500).json({
                success: false,
                message: "Could not load payment history.",
                data: [],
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
