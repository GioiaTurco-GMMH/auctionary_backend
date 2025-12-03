const questions = require('../models/question.server.model');
const Joi = require('joi');
const { cleanProfanity } = require('../lib/profanity.filter');

/**
 * Get all questions for a specific item
 * GET /item/:itemId/question
 * Returns 404 if item doesn't exist
 * Returns 200 with questions array (can be empty) if item exists
 */
const get_questions = (req, res) => {
  // Schema for item_id parameter validation
  const itemIdSchema = Joi.object({
    itemid: Joi.number().integer().positive().required()
  });

  const { error: validationError } = itemIdSchema.validate({ itemid: req.params.itemid });
  if (validationError) {
    return res.status(400).json({ 
      error_message: validationError.details[0].message 
    });
  }

  const itemId = parseInt(req.params.itemid);

  // Get questions from the database using the model function
  questions.get_questions(itemId, (err, questionsList) => {
    if (err) {
      console.error('Error retrieving questions:', err);
      
      if (err.statusCode === 404) {
        return res.status(404).json({ 
          error_message: 'Item not found' 
        });
      }
      
      return res.status(500).json({ 
        error_message: 'Server error'
      });
    }

    // Return questions array (can be empty if no questions exist)
    return res.status(200).json(questionsList);
  });
};

/**
 * Ask a question about a specific item (requires user validation)
 * POST /item/:itemId/question
 * Returns 403 if user is the item creator (can't ask questions on own items)
 * Returns 404 if item doesn't exist
 * Returns 201 with question_id if successful
 */
const add_question = (req, res) => {
  // Check authentication - verify user session token is valid
  const authenticatedUserId = req.authenticatedUserId;
  if (!authenticatedUserId) {
    return res.status(401).json({ 
      error_message: 'Unauthorised' 
    });
  }

  // Validate item_id parameter using Joi schema
  const itemIdSchema = Joi.object({
    itemid: Joi.number().integer().positive().required()
  });

  const { error: paramValidationError } = itemIdSchema.validate({ itemid: req.params.itemid });
  if (paramValidationError) {
    return res.status(400).json({ 
      error_message: paramValidationError.details[0].message 
    });
  }

  // Validate request body - ensure question text is present and within length limits
  const questionBodySchema = Joi.object({
    question_text: Joi.string().min(1).max(500).required()
  }).unknown(false); // Reject any extra fields

  const { error: bodyValidationError } = questionBodySchema.validate(req.body);
  if (bodyValidationError) {
    return res.status(400).json({ 
      error_message: bodyValidationError.details[0].message 
    });
  }

  const itemId = parseInt(req.params.itemid);
  const askedByUserId = authenticatedUserId;
  const { question_text: questionText } = req.body;

  //Check if question includes profanity text and clean it
  const cleanedQuestionText = cleanProfanity(questionText);

  // Add question to database using model function
  questions.add_question(itemId, askedByUserId, cleanedQuestionText, (err, newQuestionId) => {
    if (err) {
      console.error('Error adding question:', err);
      
      // Check if error is due to non-existent item (404)
      if (err.statusCode === 404) {
        return res.status(404).json({ 
          error_message: 'Item not found' 
        });
      }
      
      // Check if error is due to item creator trying to ask question (403)
      if (err.statusCode === 403) {
        return res.status(403).json({ 
          error_message: 'Forbidden - item creators cannot ask questions on their own items' 
        });
      }
      
      return res.status(500).json({ 
        error_message: 'Internal server error whilst adding question' 
      });
    }

    // Return the newly created question_id with 200 OK status (tests expect 200)
    return res.status(200).json({ 
      question_id: newQuestionId 
    });
  });
};

/**
 * Answer a question
 * POST /question/:questionId
 * Requires authentication - only item creator can answer
 * Returns 404 if question doesn't exist
 * Returns 403 if user is not the item creator
 * Returns 200 if successful
 */
const add_answer = (req, res) => {
  // Check authentication - verify user session token is valid
  const authenticatedUserId = req.authenticatedUserId;
  if (!authenticatedUserId) {
    return res.status(401).json({ 
      error_message: 'Unauthorised' 
    });
  }

  // Validate question_id parameter using Joi schema
  const questionIdSchema = Joi.object({
    questionid: Joi.number().integer().positive().required()
  });

  const { error: paramValidationError } = questionIdSchema.validate({ questionid: req.params.questionid });
  if (paramValidationError) {
    return res.status(400).json({ 
      error_message: paramValidationError.details[0].message 
    });
  }

  // Validate request body - ensure answer_text is present and within length limits
  const answerBodySchema = Joi.object({
    answer_text: Joi.string().min(1).max(1000).required()
  }).unknown(false); // Reject any extra fields

  const { error: bodyValidationError } = answerBodySchema.validate(req.body);
  if (bodyValidationError) {
    return res.status(400).json({ 
      error_message: bodyValidationError.details[0].message 
    });
  }

  const questionId = parseInt(req.params.questionid);
  const { answer_text: answerText } = req.body;

  //Check if answer includes profanity text and clean it
  const cleanedAnswerText = cleanProfanity(answerText);

  // Get the question to find associated item_id and verify it exists
  questions.getQuestionById(questionId, (err, question) => {
    if (err) {
      console.error('Error retrieving question:', err);
      if (err.statusCode === 404) {
        return res.status(404).json({ error_message: 'Question not found' });
      }
      return res.status(500).json({ 
        error_message: 'Internal server error whilst retrieving question' 
      });
    }

    // Check if question exists
    if (!question) {
      return res.status(404).json({ 
        error_message: 'Question not found' 
      });
    }

    // Retrieve the item to get creator_id and verify user is the item creator
    questions.getItemById(question.item_id, (err, item) => {
      if (err) {
        console.error('Error retrieving item:', err);
        if (err.statusCode === 404) {
          return res.status(404).json({ error_message: 'Item not found' });
        }
        return res.status(500).json({ 
          error_message: 'Internal server error whilst retrieving item' 
        });
      }

      if (!item) {
        return res.status(404).json({ 
          error_message: 'Item not found' 
        });
      }

      // Verify that only the item creator can answer questions on their items
      if (authenticatedUserId !== item.creator_id) {
        return res.status(403).json({ 
          error_message: 'Forbidden - only the item creator can answer questions' 
        });
      }

      // Add the answer to database if all authorisation checks pass
      questions.add_answer(cleanedAnswerText, questionId, (err, updatedRowCount) => {
        if (err) {
          console.error('Error adding answer:', err);
          return res.status(500).json({ 
            error_message: 'Internal server error whilst adding answer' 
          });
        }
        
        // Verify question was found and updated (should always be > 0 here due to earlier check)
        if (updatedRowCount === 0) {
          return res.status(404).json({ 
            error_message: 'Question not found' 
          });
        }
        
        // Return success response with 200 status
        return res.status(200).json({ 
          message: 'Answer added successfully' 
        });
      });
    });
  });
};

module.exports = {
    get_questions,
    add_question,
    add_answer
};