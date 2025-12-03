const users = require('../models/user.server.model'); // import user model functions
const Joi = require('joi'); // import joi for validation

// Schema for user registration - validates all required fields
const userSchema = Joi.object({
  first_name: Joi.string().min(1).required(),
  last_name: Joi.string().min(1).required(),
  email: Joi.string().email().required(),
  password: Joi.string()
    .min(8)
    .max(30)
    .pattern(new RegExp('^(?=.*[a-z])(?=.*[A-Z])(?=.*\\d)(?=.*[!@#$%^&*])'))
    .required()
    .messages({
      'string.pattern.base': 'Password must contain at least one number, one uppercase letter, one lowercase letter, and one special character',
      'string.min': 'Password must be at least 8 characters',
      'string.max': 'Password must be no longer than 30 characters'
    })
}).unknown(false);

const create_account = (req, res) => {
  // Step 1: Validate request body against schema.
  const { error } = userSchema.validate(req.body);
  if (error) {
    return res.status(400).json({ error_message: error.details[0].message });
  }

  // Step 2: Pull validated fields out of the body and normalise trimming.
  // The Joi schema already enforces presence/format; trimming prevents
  // accidental leading/trailing whitespace from being stored.
  const { first_name, last_name, email, password } = req.body;
  const newUser = {
    first_name: first_name.trim(),
    last_name: last_name.trim(),
    email: email.trim(),
    password: password
  };

  // Step 3: Delegate to model to insert the new user record.
  // The model passes back an error or the new user's ID via callback.
  users.addNewUser(newUser, (err, userId) => {
    if (err) {
        // Handle database unique constraint error for email
        if (err.code === 'SQLITE_CONSTRAINT') {
        // Consistent, testable behaviour for duplicate email
        return res.status(400).json({ error_message: 'Email already in use' });
        }
        // All other database errors
        console.error('User creation error:', err);
        return res.status(500).json({ error_message: 'User creation failed' });
    }
    // Success path
    return res.status(201).json({ user_id: userId });
    });
};

// Schema for login - validates email and password are present
const loginSchema = Joi.object({
  email: Joi.string().email().required(),
  password: Joi.string().required()
});

const login = (req, res) => {
  // Validate login credentials (email + password). 
  const { error } = loginSchema.validate(req.body);
  if (error) {
    return res.status(400).json({ error_message: error.details[0].message });
  }

  const { email, password } = req.body;

  // Authenticate: the model returns (err, userId).
  users.authenticateUser(email, password, (err, userId) => {
    if (err === 400) {
      return res.status(400).json({ error_message: "Wrong email/password" });
    }
    if (err) {
      // Unexpected DB error
      console.error("Error authenticating user:", err);
      return res.status(500).json({ error_message: "Internal server error" });
    }

    // On successful authentication, manage session tokens:
    // - If a token already exists for the user, return it
    // - Otherwise generate, store and return a new token
    users.getToken(userId, (err, token) => {
      if (err) {
        console.error("Error retrieving token:", err);
        return res.status(500).json({ error_message: "Internal server error" });
      }

      if (token) {
        return res.status(200).json({ user_id: userId, session_token: token });
      }

      users.setToken(userId, (err, newToken) => {
        if (err) {
          console.error("Cannot generate token:", err);
          return res.status(500).json({ error_message: "Internal server error" });
        }

        return res.status(200).json({ user_id: userId, session_token: newToken });
      });
    });
  });
};

const logout = (req, res) => {
  const token = req.get('X-Authorization');
  
  if (!token) {
    return res.status(401).send("Unauthorized: No session token provided");
  }

  // Use model function to clear token
  users.removeToken(token, (err) => {
    if (err === 401) {
      return res.status(401).send("Unauthorized");
    }

    if (err) {
      console.error("Logout error:", err);
      return res.status(500).send("Internal server error");
    }

    return res.status(200).send("Logout successful");
  });
}

// Schema for validating user_id parameter - ensures it's a positive integer
const userIdSchema = Joi.object({
  user_id: Joi.number().integer().positive().required()
});

const get_user_by_id = (req, res) => { 
  // Validate user_id parameter
  const { error } = userIdSchema.validate({ user_id: req.params.user_id });
  if (error) {
    return res.status(400).send("User ID invalid");
  }
  
  // Parse validated user ID
  const userId = Number.parseInt(req.params.user_id, 10);
  
  // Return user information
  users.getUserById(userId, (err, user) => {
    if (err === 404) {
      return res.status(404).send("User not found");
    }
    
    if (err) {
      console.error("Error retrieving user:", err);
      return res.status(500).send("Internal server error");
    }
    
    // Get user's selling items
    users.getUserSellingItems(userId, (err, selling) => {
      if (err) {
        console.error("Error retrieving selling items:", err);
        return res.status(500).send("Internal server error");
      }
      
      // Get items user is bidding on
      users.getUserBiddingItems(userId, (err, biddingOn) => {
        if (err) {
          console.error("Error retrieving bidding items:", err);
          return res.status(500).send("Internal server error");
        }
        
        // Get user's ended auctions
        users.getUserEndedAuctions(userId, (err, auctionsEnded) => {
          if (err) {
            console.error("Error retrieving ended auctions:", err);
            return res.status(500).send("Internal server error");
          }
          
          // Construct user details object and return response
          const userDetails = {
            user_id: user.user_id,
            first_name: user.first_name,
            last_name: user.last_name,
            selling: selling,
            bidding_on: biddingOn,
            auctions_ended: auctionsEnded
          };
          return res.status(200).json(userDetails);
        });
      });
    });
  });
};

module.exports = {
  create_account,
  login,
  logout,
  get_user_by_id
};