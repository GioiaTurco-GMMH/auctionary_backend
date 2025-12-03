const db = require("../../database");

/**
 * Helper function to check if an item exists
 * @param {number} itemId - The item ID to check
 * @param {function} done - Callback function (err, exists)
 */
const checkItemExists = (itemId, done) => {
  const checkSql = 'SELECT item_id FROM items WHERE item_id = ?';
  
  db.get(checkSql, [itemId], (err, row) => {
    if (err) {
      return done(err);
    }
    return done(null, !!row);
  });
};

/**
 * Get all questions for a specific item
 * Returns 404 if item doesn't exist
 * Returns questions ordered by question_id DESC (newest first)
 */
const get_questions = (itemId, done) => {
  // First check if item exists
  checkItemExists(itemId, (err, exists) => {
    if (err) {
      return done(err);
    }
    
    if (!exists) {
      const error = new Error('Item not found');
      error.statusCode = 404;
      return done(error);
    }
    
    // Item exists, get questions with aliased fields
    const sql = `
      SELECT 
        question_id,
        question as question_text,
        answer as answer_text
      FROM questions
      WHERE item_id = ?
      ORDER BY question_id DESC
    `;
    
    db.all(sql, [itemId], (err, rows) => {
      if (err) {
        return done(err);
      }
      
      return done(null, rows);
    });
  });
};

/**
 * Add a new question for an item
 * Checks if item exists (404 if not)
 * Checks if user is item creator (403 if yes - creators can't ask questions on their own items)
 */
const add_question = (itemId, askedByUserId, questionText, done) => {
  // First check if item exists
  checkItemExists(itemId, (err, exists) => {
    if (err) {
      return done(err);
    }
    
    if (!exists) {
      const error = new Error('Item not found');
      error.statusCode = 404;
      return done(error);
    }
    
    // Item exists, now check if user is the item creator
    const checkCreatorSql = 'SELECT creator_id FROM items WHERE item_id = ?';
    
    db.get(checkCreatorSql, [itemId], (err, row) => {
      if (err) {
        return done(err);
      }
      
      // Check if user is the item creator
      if (row.creator_id === askedByUserId) {
        const error = new Error('Forbidden - item creators cannot ask questions on their own items');
        error.statusCode = 403;
        return done(error);
      }
      
      // User is not the creator, proceed to add question
      const insertSql = `
        INSERT INTO questions (item_id, asked_by, question)
        VALUES (?, ?, ?)
      `;
      
      db.run(insertSql, [itemId, askedByUserId, questionText], function(err) {
        if (err) {
          return done(err);
        }
        
        return done(null, this.lastID);
      });
    });
  });
};

/**
 * Add an answer to a question
 */
const add_answer = (answerText, questionId, done) => {
  const sql = `
    UPDATE questions 
    SET answer = ?
    WHERE question_id = ?
  `;
  
  db.run(sql, [answerText, questionId], function(err) {
    if (err) {
      return done(err);
    }
    
    return done(null, this.changes);
  });
};

/**
 * Get a question by ID
 */
const getQuestionById = (questionId, done) => {
  const sql = 'SELECT * FROM questions WHERE question_id = ?';
  
  db.get(sql, [questionId], (err, row) => {
    if (err) {
      return done(err);
    }
    
    if (!row) {
      const notFoundError = new Error('Question not found');
      notFoundError.statusCode = 404;
      return done(notFoundError);
    }
    
    return done(null, row);
  });
};

/**
 * Get an item by ID with creator information
 */
const getItemById = (itemId, done) => {
  const sql = 'SELECT item_id, creator_id FROM items WHERE item_id = ?';
  
  db.get(sql, [itemId], (err, row) => {
    if (err) {
      return done(err);
    }
    
    if (!row) {
      const notFoundError = new Error('Item not found');
      notFoundError.statusCode = 404;
      return done(notFoundError);
    }
    
    return done(null, row);
  });
};

module.exports = {
  get_questions,
  add_question,
  add_answer,
  getQuestionById,
  getItemById
};