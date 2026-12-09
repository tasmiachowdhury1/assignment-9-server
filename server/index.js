
const express = require("express");
const cors = require("cors");
require("dotenv").config();

const app = express();

app.use(cors());
app.use(express.json());

app.get("/", (req, res) => {
    res.send("FixMate API is running!");
});

app.get("/api/services", (req, res) => {
    res.send("Services API is working!");
});

const PORT = process.env.PORT || 5000;

app.listen(PORT, () => {
    console.log(`FixMate server running on port ${PORT}`);
});
