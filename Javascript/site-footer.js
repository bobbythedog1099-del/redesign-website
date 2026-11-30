class MarvinFooter extends HTMLElement {
  connectedCallback() {
    if (this.firstElementChild) return;

    this.innerHTML = `
      <footer class="site-footer">
        <div class="site-footer-inner">
          <div class="site-footer-grid">
            <div class="site-footer-brand">
              <a class="site-footer-logo" href="home.html" aria-label="Marvin Studio home">
                <img src="../assets/universal/marvin-logo-lossless.webp" alt="Marvin Studio" width="1788" height="648" loading="lazy">
              </a>
              <h2>Location</h2>
              <p class="site-footer-detail">Studio address</p>
            </div>

            <section>
              <h2>Contact</h2>
              <dl>
                <dt>WhatsApp</dt>
                <dd class="site-footer-detail">WhatsApp number</dd>
                <dt>Email</dt>
                <dd class="site-footer-detail">Email address</dd>
              </dl>
            </section>

            <section>
              <h2>Social</h2>
              <dl>
                <dt>Instagram</dt>
                <dd class="site-footer-detail">@instagram-handle</dd>
                <dt>TikTok</dt>
                <dd class="site-footer-detail">@tiktok-handle</dd>
              </dl>
            </section>

            <nav aria-label="Footer navigation">
              <h2>Explore</h2>
              <ul>
                <li><a href="home.html#photo-formats-title">Photo Formats</a></li>
                <li><a href="book-session.html">Book a Session</a></li>
                <li><a href="book-event.html">Book an Event</a></li>
              </ul>
            </nav>
          </div>
          <p class="site-footer-copyright">© ${new Date().getFullYear()} MARVIN Studio</p>
        </div>
      </footer>`;
  }
}

customElements.define("marvin-footer", MarvinFooter);
