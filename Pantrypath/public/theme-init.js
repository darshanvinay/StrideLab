try {
  var savedTheme = localStorage.getItem('pantrypath-theme');
  document.documentElement.dataset.theme = savedTheme === 'light' || savedTheme === 'dark'
    ? savedTheme
    : (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark');
} catch (_) {
  document.documentElement.dataset.theme = 'dark';
}
