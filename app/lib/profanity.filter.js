const profanityCleaner = require('profanity-cleaner');

/**
 * Clean profanity from text (replace with asterisks)
 * @param {string} text - The text to clean
 * @returns {string} - Cleaned text
 */
const cleanProfanity = (text) => {
  return profanityCleaner.clean(text);
};

module.exports = {
  cleanProfanity
};
