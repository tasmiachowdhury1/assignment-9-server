
require("dotenv").config();

const express = require("express");
const cors = require("cors");
const { connectDB, getDB } = require("./db");

const app = express();

app.use(cors());
app.use(express.json());

app.get("/", (req, res) => {
    res.send("FixMate API is running!");
});

app.get("/api/services", async (req, res) => {
    try {
        const db = getDB();

        const services = await db
            .collection("services")
            .find({})
            .toArray();

        res.status(200).json({
            success: true,
            message: "Services fetched successfully",
            data: services,
        });
    } catch (error) {
        console.error(error);

        res.status(500).json({
            success: false,
            message: "Failed to fetch services",
        });
    }
});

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
