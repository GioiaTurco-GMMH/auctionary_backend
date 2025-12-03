const items = require('../models/core.server.model');
const users = require('../models/user.server.model'); //Required for token handling
const Joi = require('joi');

// Define Joi schema to validate and restrict query parameters
const searchSchema = Joi.object({
  q: Joi.string().max(80).optional(),                              // Search keyword for item name
  status: Joi.string().valid('BID', 'OPEN', 'ARCHIVE').optional(), // Status filter
  limit: Joi.number().integer().min(1).max(100).default(20),       // Pagination: items per page
  offset: Joi.number().integer().min(0).default(0)                 // Pagination: start index
});

const search_items = (req, res) => {
  //Validate query parameters using joi schema
  const { error, value } = searchSchema.validate(req.query);
  if (error) return res.status(400).json({ error: error.details[0].message });

  //If specific status filters are requested, authentication is mandatory
  const statusRequiresAuth = ['BID', 'OPEN', 'ARCHIVE'].includes(value.status);
  const token = req.get('X-Authorization');

  if (statusRequiresAuth) {
    // If no valid token provided, reject request
    if (!token) {
      return res.status(400).json({ error: 'Status filter requires user login.' });
    }
    // call user model to validate token and get user ID
    users.getIDFromToken(token, function(err, user_id) {
      // Check for callback errors first
      if (err) {
        console.error('Error validating token:', err);
        return res.status(401).json({ error: 'Session token invalid.' });
      }

      if (!user_id) {
        return res.status(401).json({ error: 'Session token invalid.' });
      }

      // Apply user_id to the filter options and proceed with search
      const opts = { ...value, user_id };
      items.searchItems(opts, (err, rows) => {
        if (err) {
          console.error('Search error:', err);
          return res.status(500).json({ error: 'Search error.' });
        }
        res.status(200).json(rows); // Always send an array
      });
    });
  } else {
    // Search without user-specific filters
    items.searchItems(value, (err, rows) => {
      if (err) return res.status(500).json({ error: 'Search failed.' });
      res.status(200).json(rows); // Always send an array
    });
  }
};

// Define schema for new item validation
// end_date: must be a future time, given as epoch ms (number)
const itemSchema = Joi.object({
    name: Joi.string().min(1).max(75).required(),
    description: Joi.string().min(1).max(350).required(),
    starting_bid: Joi.number().integer().positive().required(),
    end_date: Joi.date().timestamp('javascript').greater('now').required()
}).unknown(false); //extra fields invalid

const create_item = (req, res) => {
    try {
        // Ensure user is authenticated 
        if (!req.authenticatedUserId) {
            return res.status(401).json({ error_message: "Unauthorised" });
        }

        // Validate the request body against the schema
        const { error, value } = itemSchema.validate(req.body);
        if (error) {
            return res.status(400).json({ error_message: error.details[0].message });
        }

        // Extract and clean fields from validated value
        const { name, description, starting_bid } = value;

        // Convert end_date to epoch integer timestamp 
        const end_date = value.end_date.getTime();

        //Default start_date to current time
        const start_date = Date.now();

        // Build the new item object for insertion
        const newItem = {
            name: name.trim(),
            description: description.trim(),
            starting_bid,
            start_date,          
            end_date,             
            creator_id: req.authenticatedUserId
        };

        // Insert the item into the database calling model function
        items.addItem(newItem, (err, itemId) => {
            if (err) {
                console.error("Create item failed:", err);
                return res.status(500).json({ error_message: "Create item error" });
            }

            // if created successfully, return the new item's ID
            return res.status(201).json({ item_id: itemId });
        });
    } catch (error) {
        console.error("Cannot create item:", error);
        return res.status(500).json({ error_message: "Server error" });
    }
};

//Define schema to validate item ID parameter
const itemIDSchema = Joi.object({
    item_id: Joi.number().integer().positive().required()
});

//Get details for a specific item by ID
const get_item = (req, res) => {
    //Validate item ID param is a positive integer
    const {error} = itemIDSchema.validate({item_id: req.params.itemId});
    if (error) {
        return res.status(400).json({ error_message: error.details[0].message });
    }

    //Parse validated item ID
    const itemId = Number.parseInt(req.params.itemId, 10); 

    //Get item details from model
    items.getItemById(itemId, (err, item) => {
        if (err === 404) {
            return res.status(404).json({ error_message: "Item not found" });
        }

        if (err) {
            console.error("Error retrieving item:", err);
            return res.status(500).json({ error_message: "Server error" });
        }

        // Explicit null check for missing item
        if (!item) {
            return res.status(404).json({ error_message: "Item not found" });
        }

        return res.status(200).json(item);
    });  
}

// Define schema for new bid validation
const bidSchema = Joi.object({
    amount: Joi.number().integer().positive().required()
}).unknown(false); // Reject extra fields

//Create a new bid on an auction item (authentication needed)
const create_bid = (req, res) => {
    try {
        if (!req.authenticatedUserId) {
            return res.status(401).json({ error_message: "Unauthorised" });
        }

        // Check item ID is valid
        const { error: paramError } = itemIDSchema.validate({ item_id: req.params.itemId });
        if (paramError) {
            return res.status(400).json({ error_message: paramError.details[0].message });
        }

        // Parse validated item ID
        const itemId = Number.parseInt(req.params.itemId, 10);

        // Validate request body against bid schema
        const { error: bodyError, value } = bidSchema.validate(req.body);
        if (bodyError) {
            return res.status(400).json({ error_message: bodyError.details[0].message });
        }

        const { amount } = value;
        const userId = req.authenticatedUserId;

        // Verify the item exists
        items.getItemById(itemId, (err, item) => {
            // Check if model explicitly returned a 404 error
            if (err === 404) {
                return res.status(404).json({ error_message: "Item not found" });
            }

            // Guard clause: check item exists even if no error was returned
            // (handles cases where model returns null/undefined for missing items)
            if (!item) {
                return res.status(404).json({ error_message: "Item not found" });
            }

            // Business logic check: prevent sellers from bidding on their own items
            if (item.creator_id === userId) {
                return res.status(403).json({ error_message: "You cannot bid as the seller on this item" });
            }
            
            // Business logic check: cannot bid on ended auction
            const now = Date.now();
            if (item.end_date <= now) {
                return res.status(400).json({ error_message: "Auction has ended" });
            }

            // Any other errors
            if (err) {
                console.error("Getting item error", err);
                return res.status(500).json({ error_message: "Server error" });
            }

            //Call model funtion to return highest bid
            items.getCurrentBid(itemId, (err, currentBid) => {
                if (err) {
                    console.error("Error retrieving current bid:", err);
                    return res.status(500).json({ error_message: "Server error" });
                }

                // Determine the minimum required bid
                const minimumBid = currentBid || item.starting_bid;

                //Check new bid is higher than the current one
                if (amount <= minimumBid) {
                    return res.status(400).json({ 
                        error_message: `Bid must be higher than current bid of ${minimumBid}` 
                    });
                }

                // Create timestamp using current datetime
                const timestamp = Date.now();

                // Call model function to create bid
                items.createBid(itemId, userId, amount, (err) => {
                    if (err) {
                        console.error("Error creating bid:", err);
                        return res.status(500).json({ error_message: "Server error" });
                    }

                    return res.status(201).json({ message: "Bid received" });
                });
            });
        });
    } catch (error) {
        console.error("Bid creation failed:", error);
        return res.status(500).json({ error_message: "Server error" });
    }
}; 

//Get all bids for an auction item
const get_bid = (req, res) => {
    try {
        // Validate itemId parameter
        const { error } = itemIDSchema.validate({ item_id: req.params.itemId });
        if (error) {
            return res.status(400).json({ error_message: error.details[0].message });
        }

        // Parse validated item ID
        const itemId = Number.parseInt(req.params.itemId, 10);

        // Verify the item exists
        items.getItemById(itemId, (err, item) => {
            if (err === 404) {
                return res.status(404).json({ error_message: "Item not found" });
            }

            if (!item) {
            return res.status(404).json({ error_message: "Item not found" });
    }
            if (err) {
                console.error("Getting item error", err);
                return res.status(500).json({ error_message: "Server error" });
            }

            //Call model function to get bid history
            items.getBidHistory(itemId, (err, bids) => {
                if (err) {
                    console.error("Error retrieving bid history:", err);
                    return res.status(500).json({ error_message: "Server error" });
                }

                return res.status(200).json(bids);
            });
        });
    } catch (error) {
        console.error("Get bid error:", error);
        return res.status(500).json({ error_message: "Server error" });
    }
}; 

module.exports = {
    search_items,
    create_item,
    get_item,
    create_bid,
    get_bid
};