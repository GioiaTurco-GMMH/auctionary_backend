const db = require('../../database');

/**
 * Search items depending on the filters.
 * - status BID: items bid on by user
 * - status OPEN: items created by user with end_date in the future (active auctions)
 * - status ARCHIVE: items created by user with end_date in the past (ended auctions)
 * - otherwise: public search
 */
function searchItems(options, done) {
  let sql = `
    SELECT items.item_id, items.name, items.description, items.end_date,
      users.user_id as creator_id, users.first_name, users.last_name
    FROM items
    JOIN users ON items.creator_id = users.user_id
    WHERE 1=1
  `;
  let params = [];

  // Search string filter
  if (options.q) {
    sql += ' AND items.name LIKE ?';
    params.push(`%${options.q}%`);
  }
  
  // Status filters with user id (if provided)
  if (options.status === 'BID' && options.user_id) {
    sql += ' AND items.item_id IN (SELECT DISTINCT item_id FROM bids WHERE user_id = ?)';
    params.push(options.user_id);
  }
  if (options.status === 'OPEN' && options.user_id) {
    // OPEN: items created by user with end_date in the future (active)
    sql += ' AND items.creator_id = ? AND items.end_date > ?';
    params.push(options.user_id, Date.now());
  }
  if (options.status === 'ARCHIVE' && options.user_id) {
    // ARCHIVE: items created by user with end_date in the past (ended)
    sql += ' AND items.creator_id = ? AND items.end_date <= ?';
    params.push(options.user_id, Date.now());
  }

  // Pagination
  sql += ' LIMIT ? OFFSET ?';
  params.push(options.limit, options.offset);

  // Run statement
  db.all(sql, params, (err, rows) => {
    if (err) return done(err);
    return done(null, rows);
  });
}

//Add a new item to the database
const addItem = (itemData, done) => {
    const sql = `
        INSERT INTO items (name, description, starting_bid, start_date, end_date, creator_id)
        VALUES (?, ?, ?, ?, ?, ?)
    `;

    const values = [
        itemData.name,
        itemData.description,
        itemData.starting_bid,
        itemData.start_date,
        itemData.end_date,
        itemData.creator_id
    ];

    db.run(sql, values, function(err) {
        if (err) {
            return done(err);
        }
        return done(null, this.lastID);
    });
};

//Get item by ID with creator information and current bid details
const getItemById = (itemId, done) => {
    const sql = `
        SELECT 
            i.item_id,
            i.name,
            i.description,
            i.starting_bid,
            i.start_date,
            i.end_date,
            i.creator_id,
            u.first_name,
            u.last_name,
            MAX(b.amount) as current_bid,
            b.user_id as bid_user_id
        FROM items i
        INNER JOIN users u ON i.creator_id = u.user_id
        LEFT JOIN bids b ON i.item_id = b.item_id
        WHERE i.item_id = ?
        GROUP BY i.item_id
    `;

    db.get(sql, [itemId], (err, row) => {
        if (err) {
            return done(err);
        }
        if (!row) {
            return done(null, null); // Not found
        }

        // Build response
        const item = {
            item_id: row.item_id,
            name: row.name,
            description: row.description,
            starting_bid: row.starting_bid,
            start_date: row.start_date,
            end_date: row.end_date,
            creator_id: row.creator_id,
            first_name: row.first_name,
            last_name: row.last_name,
            current_bid: row.current_bid || row.starting_bid
        };

        // Always include current_bid_holder field (null if no bids)
        if (row.current_bid && row.bid_user_id) {
            // Need to get the bidder's name with another query
            const bidderSql ='SELECT first_name, last_name FROM users WHERE user_id = ?';
            
            db.get(bidderSql, [row.bid_user_id], (err, bidder) => {
                if (!err && bidder) {
                    item.current_bid_holder = {
                        user_id: row.bid_user_id,
                        first_name: bidder.first_name,
                        last_name: bidder.last_name
                    };
                }
                return done(null, item);
            });
        } else {
            // No bids yet, set current_bid_holder to null
            item.current_bid_holder = null;
            return done(null, item);
        }
    });
};

//Create a new bid for an item
const createBid = (itemId, userId, amount, done) => {
    const sql = `
        INSERT INTO bids (item_id, user_id, amount, timestamp)
        VALUES (?, ?, ?, ?)
    `;

    const timestamp = Date.now();

    db.run(sql, [itemId, userId, amount, timestamp], function(err) {
        if (err) {
            return done(err);
        }
        return done(null);
    });
};

//Get the current highest bid for an item
const getCurrentBid = (itemId, done) => {
    const sql = 'SELECT MAX(amount) as current_bid FROM bids WHERE item_id = ?';

    db.get(sql, [itemId], (err, row) => {
        if (err) {
            return done(err);
        }
        return done(null, row ? row.current_bid : null);
    });
};

//Get all bids for an item
const getBidHistory = (itemId, done) => {
    const sql = `
        SELECT 
            b.item_id,
            b.amount,
            b.timestamp,
            b.user_id,
            u.first_name,
            u.last_name
        FROM bids b
        INNER JOIN users u ON b.user_id = u.user_id
        WHERE b.item_id = ?
        ORDER BY b.amount DESC, b.timestamp DESC
    `;

    db.all(sql, [itemId], (err, rows) => {
        if (err) {
            return done(err);
        }
        return done(null, rows);
    });
};

module.exports = {
    searchItems,
    addItem,
    getItemById,
    createBid,
    getCurrentBid,
    getBidHistory
};

