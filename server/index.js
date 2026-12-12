
require("dotenv").config();

const express = require("express");
const cors = require("cors");
const { ObjectId } = require("mongodb");
const Stripe = require("stripe");
const { createRemoteJWKSet, jwtVerify } = require("jose");
const { connectDB, getDB } = require("./db");

const app = express();

const PORT = process.env.PORT || 5000;
const AUTH_BASE_URL = (
    process.env.AUTH_BASE_URL || "http://localhost:3000"
).replace(/\/+$/, "");

const FRONTEND_URL = (
    process.env.FRONTEND_URL || "http://localhost:3000"
).replace(/\/+$/, "");

// Every origin that may call this API. Add the production domain to
// CLIENT_URL (or FRONTEND_URL) when deploying.
const allowedOrigins = Array.from(
    new Set(
        [
            FRONTEND_URL,
            process.env.CLIENT_URL,
            "http://localhost:3000",
            "http://localhost:5173",
        ].filter(Boolean)
    )
);

app.use(
    cors({
        origin(origin, callback) {
            // Same-origin / server-to-server requests have no Origin header.
            if (!origin || allowedOrigins.includes(origin)) {
                return callback(null, true);
            }

            return callback(new Error(`Origin ${origin} is not allowed by CORS`));
        },
        credentials: true,
    })
);

const stripe = process.env.STRIPE_SECRET_KEY
    ? new Stripe(process.env.STRIPE_SECRET_KEY)
    : null;

const JWKS = createRemoteJWKSet(
    new URL(`${AUTH_BASE_URL}/api/auth/jwks`)
);

// ==========================================
// STRIPE WEBHOOK
// IMPORTANT: Must be before express.json()
// ==========================================

app.post(
    "/api/payments/webhook",
    express.raw({ type: "application/json" }),
    async (req, res) => {
        if (!stripe || !process.env.STRIPE_WEBHOOK_SECRET) {
            return res.status(500).send("Stripe webhook is not configured.");
        }

        let event;

        try {
            event = stripe.webhooks.constructEvent(
                req.body,
                req.headers["stripe-signature"],
                process.env.STRIPE_WEBHOOK_SECRET
            );
        } catch (error) {
            console.error("Stripe webhook signature error:", error.message);
            return res.status(400).send("Invalid webhook signature.");
        }

        if (event.type === "checkout.session.completed") {
            const session = event.data.object;

            if (session.payment_status !== "paid") {
                return res.status(200).json({ received: true });
            }

            try {
                const bookingId = session.metadata?.bookingId;

                if (!bookingId || !ObjectId.isValid(bookingId)) {
                    return res.status(400).send("Invalid booking ID.");
                }

                const db = getDB();
                const bookingObjectId = new ObjectId(bookingId);

                const booking = await db.collection("bookings").findOne({
                    _id: bookingObjectId,
                    status: "completed",
                });

                if (!booking) {
                    return res.status(404).send("Completed booking not found.");
                }

                // Confirm the Checkout session belongs to this booking/customer.
                if (
                    session.client_reference_id !== bookingId ||
                    session.metadata?.customerId !== booking.customerId ||
                    session.customer_email?.toLowerCase() !==
                    booking.customerEmail?.toLowerCase()
                ) {
                    return res.status(400).send("Payment details do not match.");
                }

                const existingPayment = await db.collection("payments").findOne({
                    stripeSessionId: session.id,
                });

                if (!existingPayment) {
                    await db.collection("payments").insertOne({
                        bookingId: bookingObjectId,
                        serviceTitle: booking.serviceTitle,
                        customerId: booking.customerId,
                        customerEmail: booking.customerEmail,
                        amount: (session.amount_total || 0) / 100,
                        currency: session.currency || "usd",
                        stripeSessionId: session.id,
                        stripePaymentIntentId:
                            typeof session.payment_intent === "string"
                                ? session.payment_intent
                                : session.payment_intent?.id || null,
                        paymentStatus: "paid",
                        paidAt: new Date(),
                        createdAt: new Date(),
                    });
                }

                await db.collection("bookings").updateOne(
                    {
                        _id: bookingObjectId,
                        status: "completed",
                        paymentStatus: "unpaid",
                    },
                    {
                        $set: {
                            paymentStatus: "paid",
                            paidAt: new Date(),
                            stripeSessionId: session.id,
                            updatedAt: new Date(),
                        },
                    }
                );
            } catch (error) {
                console.error("Stripe webhook processing error:", error);
                return res.status(500).send("Webhook processing failed.");
            }
        }

        res.status(200).json({ received: true });
    }
);

// JSON middleware must come after the webhook route.
app.use(express.json());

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

// ==========================================
// ROLE MIDDLEWARE
// ==========================================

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
const verifyAdmin = (req, res, next) => {
    if (req.user.role !== "admin") {
        return res.status(403).json({
            success: false,
            message: "Only admins can access this resource.",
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
// GET ALL SERVICES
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

        if (category) query.category = category;
        if (serviceMode) query.serviceMode = serviceMode;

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

        if (sort === "price-low") sortOption = { basePrice: 1 };
        if (sort === "price-high") sortOption = { basePrice: -1 };

        const services = await db.collection("services")
            .find(query)
            .sort(sortOption)
            .toArray();

        res.status(200).json({
            success: true,
            message: "Services fetched successfully.",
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
// GET SINGLE SERVICE
// GET /api/services/:id
// ==========================================

// ==========================================
// TECHNICIAN: GET MY SERVICES
// GET /api/services/mine
// ==========================================

app.get(
    "/api/services/mine",
    verifyToken,
    verifyTechnician,
    async (req, res) => {
        try {
            const db = getDB();

            const services = await db.collection("services")
                .find({ technicianEmail: req.user.email })
                .sort({ createdAt: -1 })
                .toArray();

            res.status(200).json({
                success: true,
                total: services.length,
                data: services,
            });
        } catch (error) {
            console.error("Get My Services Error:", error);
            res.status(500).json({
                success: false,
                message: "Could not load your services.",
                data: [],
            });
        }
    }
);

// ==========================================
// PUBLIC: GET SINGLE SERVICE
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

        // Attach a technician summary (photo, area, bio) for the details page.
        let technician = null;

        if (service.technicianEmail) {
            const technicianUser = await db.collection("user").findOne({
                email: service.technicianEmail,
            });

            if (technicianUser) {
                technician = {
                    name: technicianUser.name || service.technicianName || "",
                    image: technicianUser.image || null,
                    area: technicianUser.area || "",
                    bio: technicianUser.bio || "",
                    role: technicianUser.role || "technician",
                };
            }
        }

        res.status(200).json({
            success: true,
            data: {
                ...service,
                technician,
            },
        });
    } catch (error) {
        console.error("Single Service Error:", error);
        res.status(500).json({
            success: false,
            message: "Failed to fetch service.",
        });
    }
});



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
            } = req.body;

            const price = Number(basePrice);

            if (
                !title?.trim() ||
                !category?.trim() ||
                !description?.trim() ||
                !Number.isFinite(price) ||
                price <= 0 ||
                !estimatedDuration ||
                !serviceMode
            ) {
                return res.status(400).json({
                    success: false,
                    message: "Please provide all required service information.",
                });
            }
            const technician = await db.collection("user").findOne(
                { email: req.user.email },
                { projection: { name: 1 } }
            );
            const service = {
                title: title.trim(),
                category: category.trim(),
                description: description.trim(),
                basePrice: price,
                estimatedDuration,
                serviceMode,
                serviceArea: serviceArea?.trim() || "",
                image: image || "",
                technicianId: req.user.id,
                technicianName: technician?.name || "",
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
                service: {
                    ...service,
                    _id: result.insertedId,
                },
            });
        } catch (error) {
            console.error("Add Service Error:", error);

            res.status(500).json({
                success: false,
                message: "Could not add service.",
            });
        }
    }
);


// ==========================================
// TECHNICIAN: EDIT A SERVICE
// PATCH /api/services/:id
// Editing sends the service back to "pending" for admin approval.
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

            const service = await db.collection("services").findOne({
                _id: new ObjectId(id),
                technicianEmail: req.user.email,
            });

            if (!service) {
                return res.status(404).json({
                    success: false,
                    message: "Service not found or you do not own it.",
                });
            }

            const {
                title,
                category,
                description,
                image,
                basePrice,
                estimatedDuration,
                serviceMode,
                serviceArea,
                isAvailable,
            } = req.body;

            const updateData = { updatedAt: new Date() };
            let isContentEdit = false;

            if (title !== undefined) {
                if (typeof title !== "string" || !title.trim()) {
                    return res.status(400).json({
                        success: false,
                        message: "Title is required.",
                    });
                }
                updateData.title = title.trim();
                isContentEdit = true;
            }

            if (category !== undefined) {
                updateData.category = category;
                isContentEdit = true;
            }

            if (description !== undefined) {
                if (typeof description !== "string" || !description.trim()) {
                    return res.status(400).json({
                        success: false,
                        message: "Description is required.",
                    });
                }
                updateData.description = description.trim();
                isContentEdit = true;
            }

            if (image !== undefined) {
                updateData.image = image;
                isContentEdit = true;
            }

            if (basePrice !== undefined) {
                const price = Number(basePrice);

                if (!Number.isFinite(price) || price <= 0) {
                    return res.status(400).json({
                        success: false,
                        message: "Base price must be a positive number.",
                    });
                }

                updateData.basePrice = price;
                isContentEdit = true;
            }

            if (estimatedDuration !== undefined) {
                updateData.estimatedDuration = estimatedDuration;
                isContentEdit = true;
            }

            if (serviceMode !== undefined) {
                updateData.serviceMode = serviceMode;
                isContentEdit = true;
            }

            if (serviceArea !== undefined) {
                updateData.serviceArea = serviceArea;
                isContentEdit = true;
            }

            if (isAvailable !== undefined) {
                updateData.isAvailable = Boolean(isAvailable);
            }

            // Availability toggles keep their status; content edits go back
            // to pending so the admin re-approves the changed listing.
            if (isContentEdit) {
                updateData.approvalStatus = "pending";
            }

            if (Object.keys(updateData).length === 1) {
                return res.status(400).json({
                    success: false,
                    message: "Nothing to update.",
                });
            }

            await db.collection("services").updateOne(
                { _id: new ObjectId(id) },
                { $set: updateData }
            );

            const updated = await db
                .collection("services")
                .findOne({ _id: new ObjectId(id) });

            res.status(200).json({
                success: true,
                message: isContentEdit
                    ? "Service updated. It is now waiting for admin approval."
                    : "Service availability updated.",
                service: updated,
            });
        } catch (error) {
            console.error("Update Service Error:", error);

            res.status(500).json({
                success: false,
                message: "Could not update service.",
            });
        }
    }
);

// ==========================================
// TECHNICIAN: DELETE A SERVICE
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
                message: "Could not delete service.",
            });
        }
    }
);


// ==========================================
// CUSTOMER: GET MY BOOKINGS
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
// CUSTOMER: CANCEL REQUESTED BOOKING
// PATCH /api/bookings/:id/cancel
// ==========================================

app.patch(
    "/api/bookings/:id/cancel",
    verifyToken,
    verifyCustomer,
    async (req, res) => {
        try {
            const { id } = req.params;

            if (!ObjectId.isValid(id)) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid booking ID.",
                });
            }

            const db = getDB();

            const result = await db.collection("bookings").updateOne(
                {
                    _id: new ObjectId(id),
                    customerId: req.user.id,
                    status: "requested",
                },
                {
                    $set: {
                        status: "cancelled",
                        updatedAt: new Date(),
                    },
                }
            );

            if (!result.modifiedCount) {
                return res.status(400).json({
                    success: false,
                    message: "Only your requested bookings can be cancelled.",
                });
            }

            res.status(200).json({
                success: true,
                message: "Booking cancelled successfully.",
            });
        } catch (error) {
            console.error("Cancel Booking Error:", error);

            res.status(500).json({
                success: false,
                message: "Could not cancel booking.",
            });
        }
    }
);



// ==========================================
// TECHNICIAN: GET MY BOOKING REQUESTS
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
                .find({ technicianEmail: req.user.email })
                .sort({ createdAt: -1 })
                .toArray();

            res.status(200).json({
                success: true,
                message: "Technician bookings fetched successfully.",
                total: bookings.length,
                bookings,
            });
        } catch (error) {
            console.error("Technician Bookings Error:", error);

            res.status(500).json({
                success: false,
                message: "Could not load booking requests.",
                bookings: [],
            });
        }
    }
);

// ==========================================
// TECHNICIAN: UPDATE BOOKING STATUS
// PATCH /api/bookings/:id/status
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

            const allowedStatuses = [
                "accepted",
                "rejected",
                "in-progress",
                "completed",
            ];

            if (!allowedStatuses.includes(status)) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid booking status.",
                });
            }

            const booking = await db.collection("bookings").findOne({
                _id: new ObjectId(id),
                technicianEmail: req.user.email,
            });

            if (!booking) {
                return res.status(404).json({
                    success: false,
                    message: "Booking not found or you do not own this booking.",
                });
            }

            const validTransitions = {
                requested: ["accepted", "rejected"],
                accepted: ["in-progress"],
                "in-progress": ["completed"],
            };

            const possibleStatuses = validTransitions[booking.status] || [];

            if (!possibleStatuses.includes(status)) {
                return res.status(400).json({
                    success: false,
                    message: `Cannot change booking from ${booking.status} to ${status}.`,
                });
            }

            const updateData = {
                status,
                updatedAt: new Date(),
            };

            if (status === "completed") {
                const amount = Number(finalAmount);

                if (
                    finalAmount === undefined ||
                    finalAmount === null ||
                    finalAmount === "" ||
                    !Number.isFinite(amount) ||
                    amount <= 0
                ) {
                    return res.status(400).json({
                        success: false,
                        message: "Please enter a valid final repair amount.",
                    });
                }

                updateData.finalAmount = amount;
                updateData.completedAt = new Date();
            }

            await db.collection("bookings").updateOne(
                {
                    _id: new ObjectId(id),
                    technicianEmail: req.user.email,
                    status: booking.status,
                },
                { $set: updateData }
            );

            const updatedBooking = await db.collection("bookings").findOne({
                _id: new ObjectId(id),
            });

            res.status(200).json({
                success: true,
                message: `Booking ${status} successfully.`,
                booking: updatedBooking,
            });
        } catch (error) {
            console.error("Update Booking Status Error:", error);

            res.status(500).json({
                success: false,
                message: "Could not update booking status.",
            });
        }
    }
);

// ==========================================
// CUSTOMER: CREATE REPAIR BOOKING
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
                problemDescription.trim().length < 20 ||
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
                    $in: ["requested", "accepted", "in-progress"],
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
// CUSTOMER: CREATE STRIPE CHECKOUT SESSION
// POST /api/payments/create-checkout-session
// ==========================================

app.post(
    "/api/payments/create-checkout-session",
    verifyToken,
    verifyCustomer,
    async (req, res) => {
        try {
            if (!stripe) {
                return res.status(500).json({
                    success: false,
                    message: "Stripe is not configured.",
                });
            }

            const { bookingId } = req.body;

            if (!bookingId || !ObjectId.isValid(bookingId)) {
                return res.status(400).json({
                    success: false,
                    message: "Valid booking ID required.",
                });
            }

            const db = getDB();

            const booking = await db.collection("bookings").findOne({
                _id: new ObjectId(bookingId),
                $or: [
                    { customerId: req.user.id },
                    { customerEmail: req.user.email },
                ],
            });

            if (!booking) {
                return res.status(404).json({
                    success: false,
                    message: "Booking not found.",
                });
            }

            if (booking.status !== "completed") {
                return res.status(400).json({
                    success: false,
                    message: "You can pay only after repair completion.",
                });
            }

            if (booking.paymentStatus === "paid") {
                return res.status(409).json({
                    success: false,
                    message: "This booking is already paid.",
                });
            }

            const amount = Number(booking.finalAmount);

            if (!Number.isFinite(amount) || amount <= 0) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid repair amount.",
                });
            }

            const session = await stripe.checkout.sessions.create({
                mode: "payment",
                customer_email: req.user.email,
                client_reference_id: booking._id.toString(),
                metadata: {
                    bookingId: booking._id.toString(),
                    customerId: req.user.id,
                },
                line_items: [
                    {
                        quantity: 1,
                        price_data: {
                            currency: "usd",
                            unit_amount: Math.round(amount * 100),
                            product_data: {
                                name: booking.serviceTitle || "FixMate Repair",
                            },
                        },
                    },
                ],
                success_url:
                    `${FRONTEND_URL}/payment/success?session_id={CHECKOUT_SESSION_ID}`,
                cancel_url:
                    `${FRONTEND_URL}/payment/cancel`,
            });

            res.status(200).json({
                success: true,
                url: session.url,
            });
        } catch (error) {
            console.error("Stripe Checkout Error:", error);

            res.status(500).json({
                success: false,
                message: "Could not start payment.",
            });
        }
    }
);

// ==========================================
// CUSTOMER: GET PAYMENT HISTORY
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

            const paymentHistory = await Promise.all(
                payments.map(async (payment) => {
                    const booking = payment.bookingId
                        ? await db.collection("bookings").findOne({
                            _id: new (require("mongodb").ObjectId)(payment.bookingId),
                        })
                        : null;

                    let technicianName = booking?.technicianName || "";

                    if (!technicianName && booking?.technicianId) {
                        const technician = await db.collection("user").findOne({
                            id: booking.technicianId,
                        });

                        technicianName = technician?.name || "";
                    }

                    return {
                        ...payment,
                        technicianName: technicianName || "Not assigned",
                        transactionId:
                            payment.paymentIntentId ||
                            payment.stripePaymentIntentId ||
                            payment.stripeSessionId ||
                            "N/A",
                    };
                })
            );

            res.status(200).json({
                success: true,
                message: "Payment history fetched successfully.",
                total: paymentHistory.length,
                data: paymentHistory,
            });
        } catch (error) {
            console.error("Get Customer Payments Error:", error);

            res.status(500).json({
                success: false,
                message: "Could not load your payments.",
                data: [],
            });
        }
    }
);

// ==========================================
// CUSTOMER: VERIFY A CHECKOUT SESSION
// GET /api/payments/verify?session_id=...
// ==========================================
app.get(
    "/api/payments/verify",
    verifyToken,
    verifyCustomer,
    async (req, res) => {
        try {
            if (!stripe) {
                return res.status(503).json({
                    success: false,
                    message: "Stripe is not configured.",
                });
            }

            const sessionId = req.query.session_id;

            if (!sessionId || typeof sessionId !== "string") {
                return res.status(400).json({
                    success: false,
                    message: "Missing session_id.",
                });
            }

            const db = getDB();
            const session = await stripe.checkout.sessions.retrieve(sessionId);

            if (session.payment_status !== "paid") {
                return res.status(402).json({
                    success: false,
                    message: "This payment has not completed yet.",
                });
            }

            const bookingId =
                session.metadata?.bookingId || session.client_reference_id;

            if (!bookingId || !ObjectId.isValid(bookingId)) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid booking reference.",
                });
            }

            const bookingObjectId = new ObjectId(bookingId);
            const booking = await db
                .collection("bookings")
                .findOne({ _id: bookingObjectId });

            if (!booking) {
                return res.status(404).json({
                    success: false,
                    message: "Booking not found.",
                });
            }

            // A customer may only verify their own booking.
            if (
                booking.customerEmail?.toLowerCase() !==
                req.user.email?.toLowerCase()
            ) {
                return res.status(403).json({
                    success: false,
                    message: "You cannot verify this payment.",
                });
            }

            // The webhook may have already recorded it - never save twice.
            let payment = await db.collection("payments").findOne({
                stripeSessionId: session.id,
            });

            if (!payment) {
                const paymentDocument = {
                    bookingId: bookingObjectId,
                    serviceTitle: booking.serviceTitle,
                    customerId: booking.customerId,
                    customerEmail: booking.customerEmail,
                    customerName: booking.customerName,
                    technicianName: booking.technicianName,
                    technicianEmail: booking.technicianEmail,
                    amount: (session.amount_total || 0) / 100,
                    currency: session.currency || "usd",
                    stripeSessionId: session.id,
                    stripePaymentIntentId:
                        typeof session.payment_intent === "string"
                            ? session.payment_intent
                            : session.payment_intent?.id || null,
                    transactionId:
                        typeof session.payment_intent === "string"
                            ? session.payment_intent
                            : session.payment_intent?.id || session.id,
                    paymentStatus: "paid",
                    paidAt: new Date(),
                    createdAt: new Date(),
                };

                await db.collection("payments").insertOne(paymentDocument);
                payment = paymentDocument;
            }

            await db.collection("bookings").updateOne(
                { _id: bookingObjectId, paymentStatus: "unpaid" },
                {
                    $set: {
                        paymentStatus: "paid",
                        paidAt: new Date(),
                        stripeSessionId: session.id,
                        updatedAt: new Date(),
                    },
                }
            );

            return res.status(200).json({
                success: true,
                message: "Payment verified.",
                data: {
                    amount: payment.amount,
                    currency: payment.currency || "usd",
                    serviceTitle: payment.serviceTitle,
                    transactionId:
                        payment.transactionId ||
                        payment.stripePaymentIntentId ||
                        session.id,
                    paidAt: payment.paidAt,
                },
            });
        } catch (error) {
            console.error("Payment verify error:", error);

            return res.status(500).json({
                success: false,
                message: "Could not verify the payment.",
            });
        }
    }
);

// ==========================================
// ADMIN: GET ALL SERVICES
// GET /api/admin/services
// ==========================================

app.get(
    "/api/admin/services",
    verifyToken,
    verifyAdmin,
    async (req, res) => {
        try {
            const db = getDB();

            const services = await db.collection("services")
                .find({})
                .sort({ createdAt: -1 })
                .toArray();

            res.status(200).json({
                success: true,
                total: services.length,
                data: services,
            });
        } catch (error) {
            console.error("Admin Get Services Error:", error);

            res.status(500).json({
                success: false,
                message: "Could not load services.",
                data: [],
            });
        }
    }
);
app.patch(
    "/api/admin/services/:id",
    verifyToken,
    verifyAdmin,
    async (req, res) => {
        try {
            const { id } = req.params;
            const { approvalStatus } = req.body;

            if (!ObjectId.isValid(id)) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid service ID.",
                });
            }

            if (!["approved", "rejected"].includes(approvalStatus)) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid approval status.",
                });
            }

            const db = getDB();

            const result = await db.collection("services").updateOne(
                {
                    _id: new ObjectId(id),
                    approvalStatus: "pending",
                },
                {
                    $set: {
                        approvalStatus,
                        updatedAt: new Date(),
                    },
                }
            );

            if (!result.modifiedCount) {
                return res.status(404).json({
                    success: false,
                    message: "Pending service not found.",
                });
            }

            res.status(200).json({
                success: true,
                message: `Service ${approvalStatus} successfully.`,
            });
        } catch (error) {
            console.error("Admin Update Service Error:", error);

            res.status(500).json({
                success: false,
                message: "Could not update service approval.",
            });
        }
    }
);

// ================= ADMIN USER MANAGEMENT =================

// Get all users

// ================= ADMIN USER MANAGEMENT =================

// Get all users
app.get("/api/admin/users", verifyToken, verifyAdmin, async (req, res) => {
    try {
        const db = getDB();

        const users = await db.collection("user")
            .find({})
            .sort({ createdAt: -1 })
            .project({ password: 0 })
            .toArray();

        res.status(200).json({
            success: true,
            total: users.length,
            data: users,
        });
    } catch (error) {
        console.error("Admin users error:", error);

        res.status(500).json({
            success: false,
            message: "Could not fetch users.",
        });
    }
});

// Update user role
app.patch(
    "/api/admin/users/:id/role",
    verifyToken,
    verifyAdmin,
    async (req, res) => {
        try {
            const db = getDB();
            const { id } = req.params;
            const { role } = req.body;

            const allowedRoles = ["customer", "technician", "admin"];

            if (!ObjectId.isValid(id)) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid user ID.",
                });
            }

            if (!allowedRoles.includes(role)) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid role.",
                });
            }

            if (id === req.user.id) {
                return res.status(400).json({
                    success: false,
                    message: "You cannot change your own role.",
                });
            }

            const result = await db.collection("user").updateOne(
                { _id: new ObjectId(id) },
                {
                    $set: {
                        role,
                        updatedAt: new Date(),
                    },
                }
            );

            if (result.matchedCount === 0) {
                return res.status(404).json({
                    success: false,
                    message: "User not found.",
                });
            }

            res.status(200).json({
                success: true,
                message: "User role updated successfully.",
            });
        } catch (error) {
            console.error("Update user role error:", error);

            res.status(500).json({
                success: false,
                message: "Could not update user role.",
            });
        }
    }
);

// ================= ADMIN BOOKINGS =================


app.get(
    "/api/admin/bookings",
    verifyToken,
    verifyAdmin,
    async (req, res) => {
        try {
            const db = getDB();

            const bookings = await db
                .collection("bookings")
                .find({})
                .sort({ createdAt: -1 })
                .toArray();
            console.log("FULL BOOKING:", bookings[0]);

            const users = await db
                .collection("user")
                .find({})
                .project({ name: 1, email: 1 })
                .toArray();

            const userMap = new Map(
                users.map((user) => [user.email, user.name])
            );

            const formattedBookings = bookings.map((booking) => ({
                ...booking,
                customerName:
                    userMap.get(booking.customerEmail) || "Customer",
                preferredDate: booking.preferredDate || null,
            }));

            res.status(200).json({
                success: true,
                total: formattedBookings.length,
                data: formattedBookings,
            });
        } catch (error) {
            console.error("Admin bookings error:", error);
            res.status(500).json({
                success: false,
                message: "Failed to fetch bookings",
            });
        }
    }
);



// ================= ADMIN PAYMENTS =================

app.get(
    "/api/admin/payments",
    verifyToken,
    verifyAdmin,
    async (req, res) => {
        try {
            const db = getDB();

            const payments = await db
                .collection("payments")
                .find({})
                .sort({ createdAt: -1 })
                .toArray();

            res.status(200).json({
                success: true,
                total: payments.length,
                data: payments,
            });
        } catch (error) {
            console.error("Admin payments error:", error);
            res.status(500).json({
                success: false,
                message: "Failed to fetch payments",
            });
        }
    }
);

// ==========================================
// START SERVER
// ==========================================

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
