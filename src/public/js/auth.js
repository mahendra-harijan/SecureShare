const loginForm = document.getElementById('loginForm');
const registerForm = document.getElementById('registerForm');

const getPostLoginRedirectPath = () => {
  const returnTo = new URLSearchParams(window.location.search).get('returnTo');

  if (!returnTo || !returnTo.startsWith('/')) {
    return '/dashboard';
  }

  return returnTo;
};

if (loginForm) {
  loginForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const formData = new FormData(loginForm);
    try {
      await api('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify(Object.fromEntries(formData.entries()))
      });
      window.location.href = getPostLoginRedirectPath();
    } catch (error) {
      const message = error.message || 'Login failed';
      showToast(message);
      console.error('Login error:', error);
    }
  });
}

if (registerForm) {
  registerForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const formData = new FormData(registerForm);
    try {
      const response = await api('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify(Object.fromEntries(formData.entries()))
      });
      window.location.href = '/dashboard';
    } catch (error) {
      // Show detailed validation error messages
      const message = error.message || 'Registration failed';
      showToast(message);
      console.error('Registration error details:', error);
    }
  });
}
