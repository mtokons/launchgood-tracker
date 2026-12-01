/**
 * Visit-log settings.
 *
 * The password is never stored here, only a salted PBKDF2-SHA256 hash.
 * `firebase` switches the log from "this browser only" to a shared Firestore
 * database (see README). Leave it null until a Firebase project is set up.
 */
export const LOG = {
  user: 'mtokons',
  salt: '2aebe25ebc61b8b173eef167cc4bbeed',
  hash: '9c968be5ae6acf543326a82daffd049661d71cb182250dad107b687e1cdd04cc',
  iterations: 210000,

  // Approximate location comes from this lookup. The visitor's IP address is
  // never stored, only city / region / country. Set to '' to use the browser's
  // time zone instead and send nothing to a third party.
  geoLookupUrl: 'https://get.geojs.io/v1/ip/geo.json',

  // { apiKey: '…', projectId: '…', emailDomain: 'example.com' }  -> login = user@emailDomain
  firebase: null,

  maxLocalVisits: 500,
}
