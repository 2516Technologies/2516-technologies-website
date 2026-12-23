/* Work Nouveau site script: mobile menu, contact forms (Formspree), newsletter. */
{
  const FORM = 'https://formspree.io/f/xkjbnryw';
  const EMAIL = 'hello@worknouveau.co';
  const PREVIEW = true;

  const menu = document.querySelector('.menu');
  const nav = document.getElementById('nav');
  if (menu && nav) {
    menu.addEventListener('click', () => {
      const open = nav.classList.toggle('open');
      menu.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
  }

  const say = (el, text, ok) => { if (el) { el.textContent = text; el.style.color = ok ? '#1a6b3c' : '#b00020'; } };

  document.querySelectorAll('form[data-form]').forEach(form => {
    const msg = form.querySelector('.msg');
    form.addEventListener('submit', ev => {
      ev.preventDefault();
      const fd = new FormData(form);
      if (fd.get('_gotcha')) return;
      const name = (fd.get('name') || '').toString().trim();
      const email = (fd.get('email') || '').toString().trim();
      const message = (fd.get('message') || '').toString().trim();
      if (!name || email.indexOf('@') < 1 || !message) {
        say(msg, 'Please add your name, a valid email and a message.', false);
        return;
      }
      if (PREVIEW) {
        say(msg, 'Preview only: nothing was sent. On the live site this goes to ' + EMAIL + '.', true);
        return;
      }
      fd.append('_subject', (form.dataset.subject || 'New message') + ' from ' + name);
      say(msg, 'Sending...', true);
      fetch(FORM, { method: 'POST', body: fd, headers: { Accept: 'application/json' } })
        .then(r => {
          if (r.ok) { form.reset(); say(msg, 'Thank you, ' + name + '. Your message was sent and we will follow up soon.', true); }
          else say(msg, 'Something went wrong. Please email ' + EMAIL + '.', false);
        })
        .catch(() => say(msg, 'Something went wrong. Please email ' + EMAIL + '.', false));
    });
  });

  // Newsletter: same behavior as the live site today (opens an email), until a Mailchimp form address is added.
  const NEWSLETTER_URL = '';
  document.querySelectorAll('form[data-newsletter]').forEach(form => {
    const msg = form.querySelector('.msg');
    form.addEventListener('submit', ev => {
      ev.preventDefault();
      const email = form.querySelector('input[type=email]').value.trim();
      if (email.indexOf('@') < 1) { say(msg, 'Please enter a valid email.', false); return; }
      if (PREVIEW) { say(msg, 'Preview only: nothing was sent.', true); return; }
      if (!NEWSLETTER_URL) {
        window.location.href = 'mailto:' + EMAIL + '?subject=' + encodeURIComponent('Newsletter sign-up') +
          '&body=' + encodeURIComponent('Please add me to the Work Nouveau newsletter: ' + email);
        return;
      }
      const fd = new FormData(); fd.append('EMAIL', email);
      fetch(NEWSLETTER_URL, { method: 'POST', mode: 'no-cors', body: fd }).then(() => { form.reset(); say(msg, 'Thank you for subscribing!', true); });
    });
  });
}
