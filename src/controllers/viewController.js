const render = (page) => (req, res) => res.render(`pages/${page}`, { title: 'SecureShare' });

module.exports = {
  home: render('home'),
  login: render('login'),
  register: render('register'),
  dashboard: render('dashboard'),
  sendFile: render('send'),
  receiveFile: render('receive'),
  friends: render('friends'),
  rooms: render('rooms'),
  history: render('history')
};
