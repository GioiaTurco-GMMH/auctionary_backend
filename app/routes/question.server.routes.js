const authentication = require('../lib/authentication');
const question = require('../controllers/question.server.controllers');

module.exports = function(app) {
    app.route("/item/:itemid/question")
        .get(question.get_questions);

    app.route("/item/:itemid/question")
        .post(authentication.isAuthenticated, question.add_question);   
        
    app.route("/question/:questionid")
        .post(authentication.isAuthenticated, question.add_answer);
}