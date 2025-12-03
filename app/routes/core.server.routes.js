
const auth = require('../lib/authentication');
const core = require('../controllers/core.server.controllers');

module.exports = function(app) {
    app.route("/search")
        .get(core.search_items); //search for an item (no account needed)

    app.route("/item")
    .post(auth.isAuthenticated, core.create_item); //will need name, desc, starting bid, auction end date
        
    app.route("/item/:itemId")   //get a single item details
        .get(core.get_item); 

    app.route("/item/:itemId/bid") //bid on an item
        .post(auth.isAuthenticated, core.create_bid); 

    app.route("/item/:itemId/bid") //get bid history
        .get(core.get_bid); 

}
