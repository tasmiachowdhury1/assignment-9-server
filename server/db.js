
const { MongoClient } = require("mongodb");

const client = new MongoClient(process.env.MONGO_URI);

let db;

const connectDB = async () => {
    try {
        // await client.connect();

        db = client.db("fixmateDB");

        console.log("MongoDB connected successfully!");
    } catch (error) {
        console.error("MongoDB connection failed:", error);
        throw error;
    }
};

const getDB = () => {
    if (!db) {
        throw new Error("Database is not connected!");
    }

    return db;
};

module.exports = { connectDB, getDB };
