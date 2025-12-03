const crypto = require('crypto');
const db = require('../../database'); // Require the project's database module (database.js in project root)
 
//Create and return password hash and salt as a Hex string
const getHash = function(password, salt) {
    return crypto.pbkdf2Sync(password, salt, 100000, 256, 'sha256').toString('hex');
}

 //Creates a new user with a securely hashed password
const addNewUser = (user, done) => {
    // Generate a random salt
    let salt = crypto.randomBytes(64);
    
    // Create hash using the password and salt
    let hash = getHash(user.password, salt);
    
    // Convert salt to hex string for storage
    let saltString = salt.toString('hex');
    
    // SQL to insert new user
    const sql = 'INSERT INTO users (first_name, last_name, email, password, salt) VALUES (?, ?, ?, ?, ?)';
    let values = [user.first_name, user.last_name, user.email, hash, salt.toString('hex')]
    
    db.run(sql, values, function(err) {
        if (err) return done(err);
        return done(null, this.lastID); // Return the new user's ID
    });
}
 
//Use username to get user record from database
const authenticateUser = (email, password, done) => {
    const sql = 'SELECT user_id, password, salt FROM users WHERE email = ?'

    db.get(sql, [email], (err, row) => {
        if (err) return done (err)
        if (!row) return done(400) //wrong email

        if (row.salt === null) row.salt = ''

        let salt = Buffer.from(row.salt, 'hex')

        if (row.password === getHash(password, salt)) {
            return done (false, row.user_id)
        }else{
            return done(400) //wrong password
        }         
    })
}

//Create and store a random token for the specified user
const setToken = (id, done) => {
    let token = crypto.randomBytes(16).toString('hex');

    const sql = 'UPDATE users SET session_token=? WHERE user_id=?'

    db.run(sql, [token, id], (err) => {
        return done(err, token)
    })
}

//Get user's token for selected user_id
const getToken = (id, done) => {
    const sql = 'SELECT session_token FROM users WHERE user_id = ?';
    
    db.get(sql, [id], (err, row) => {
        if (err) return done(err);
        if (!row) return done(404); // User not found
        return done(null, row.session_token);
    });
}

//Remove the token specified from the db
const removeToken = (token, done) => {
    const sql = 'UPDATE users SET session_token=null WHERE session_token=?'

    db.run(sql, [token], (err) => {
        return done(err)
    })
}

//Validate token and return the associated user ID
const getIDFromToken = (token, done) => {
    if (!token) return done(400); // No token provided
    
    const sql = 'SELECT user_id FROM users WHERE session_token = ?';
    
    db.get(sql, [token], (err, row) => {
        if (err) return done(err);
        if (!row) return done(404); // Invalid token
        return done(null, row.user_id);
    });
}

//Additional functions to get user associated data
const getUserById = (userId, done) => {
    const sql = 'SELECT user_id, first_name, last_name FROM users WHERE user_id = ?';
    
    db.get(sql, [userId], (err, row) => {
        if (err) return done(err);
        if (!row) return done(404); // User not found
        return done(null, row);
    });
};

const getUserSellingItems = (userId, done) => {
    const sql = `
        SELECT i.item_id, i.name, i.description, i.end_date, 
               i.creator_id, u.first_name, u.last_name
        FROM items i
        JOIN users u ON i.creator_id = u.user_id
        WHERE i.creator_id = ? AND i.end_date > ?
        ORDER BY i.item_id
    `;
    
    const currentTime = Math.floor(Date.now() / 1000);
    
    db.all(sql, [userId, currentTime], (err, rows) => {
        if (err) return done(err);
        return done(null, rows || []);
    });
};

const getUserBiddingItems = (userId, done) => {
    const sql = `
        SELECT DISTINCT i.item_id, i.name, i.description, i.end_date,
               i.creator_id, u.first_name, u.last_name
        FROM items i
        JOIN users u ON i.creator_id = u.user_id
        JOIN bids b ON i.item_id = b.item_id
        WHERE b.user_id = ? AND i.end_date > ?
        ORDER BY i.item_id
    `;
    
    const currentTime = Math.floor(Date.now() / 1000);
    
    db.all(sql, [userId, currentTime], (err, rows) => {
        if (err) return done(err);
        return done(null, rows || []);
    });
};

const getUserEndedAuctions = (userId, done) => {
    const sql = `
        SELECT DISTINCT i.item_id, i.name, i.description, i.end_date,
               i.creator_id, u.first_name, u.last_name
        FROM items i
        JOIN users u ON i.creator_id = u.user_id
        JOIN bids b ON i.item_id = b.item_id
        WHERE b.user_id = ? AND i.end_date <= ?
        ORDER BY i.item_id
    `;
    
    const currentTime = Math.floor(Date.now() / 1000);
    
    db.all(sql, [userId, currentTime], (err, rows) => {
        if (err) return done(err);
        return done(null, rows || []);
    });
};

//Export functions (except getHash which is private)
module.exports = {
    addNewUser,
    authenticateUser,
    getToken,
    setToken,
    removeToken,
    getUserById,
    getIDFromToken,
    getUserSellingItems,
    getUserBiddingItems,
    getUserEndedAuctions
};