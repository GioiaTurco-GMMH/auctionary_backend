const users = require('../models/user.server.model'); // Import user model

// Middleware to check if the user is authenticated
function isAuthenticated(req, res, next) {
    const token = req.get('X-Authorization');
    
    if (!token) {
        return res.status(401).send("No valid token provided");
    }

    // Call model function to validate the token
    users.getIDFromToken(token, (err, userId) => {
        if (err === 400) {
            return res.status(401).send("Unauthorized");
        }
        if (err === 404) {
            return res.status(401).send("Unauthorized");
        }
        if (err) {
            console.error("Error validating token:", err);
            return res.status(500).send("Internal server error");
        }

        // Token is valid - store the user ID in the request object
        req.authenticatedUserId = userId;
        next(); // Continue to the next middleware/controller
    });
}

module.exports = { isAuthenticated };

