<#-- Netka Academy SSO Portal login page — forked from Keycloak 25.0.6's base
     theme login.ftl (see netka.css's own file header for why this theme was
     CSS-only until now). This fork exists only to add markup Keycloak's base
     template has no slot for at all: the "SAML SSO (รอการตั้งค่า)" placeholder,
     the divider + login/สมัครสมาชิก tab affordance, and the netka wordmark/
     subheading copy above the form. template.ftl (the actual <html>/<head>/
     script-loading shell, and the fixed header->form->socialProviders->info
     section order it calls) is DELIBERATELY untouched — that file is far more
     version-coupled than this one, so leaving it alone keeps every Keycloak
     upgrade from silently breaking page structure/scripts.

     The real <form id="kc-form-login"> below (name/id attributes, action URL,
     hidden credentialId field) is copied byte-for-byte from the base theme —
     do not rename or restructure anything inside it, that's what Keycloak's
     login POST handler and JS (password visibility toggle, autofill) actually
     bind to. Everything else in this file is new, additive UI around it.

     socialProviders (Microsoft/etc.) intentionally renders INSIDE the "form"
     section here, ABOVE the <form> itself, instead of relying on template.ftl's
     separate later "socialProviders" nested-call (which still fires, but is
     left empty below) — this is what gets the visual order to match the design
     (IdP buttons, then divider, then email/password) without having to touch
     template.ftl's fixed section order.
-->
<#import "template.ftl" as layout>
<@layout.registrationLayout displayMessage=!messagesPerField.existsError('username','password') displayInfo=false; section>
    <#if section = "header">
        <div id="netka-login-header">
            <div id="netka-login-logo" aria-hidden="true"></div>
            <div id="netka-login-wordmark">netka</div>
            <div id="netka-login-title">SSO Portal</div>
        </div>
    <#elseif section = "form">
        <div id="netka-login-subtitle">เข้าสู่ระบบด้วยอีเมล บัญชี Microsoft หรือ SAML SSO</div>

        <#-- Wrapper always renders (even with zero real IdPs configured, true
             today) so button spacing/gap stays consistent whether this holds
             one placeholder or a real Microsoft/SAML button list — a real bug
             in an earlier version of this file: the pending SAML button sat
             OUTSIDE this wrapper with no margin of its own when the wrapper
             was conditionally omitted, crowding it right up against the
             subtitle above. -->
        <div id="netka-idp-buttons">
            <#-- Real, functional IdP buttons — only renders once an Identity
                 Provider (e.g. Microsoft/Entra ID) is actually configured on
                 this realm. Empty today (no IdPs configured yet), same
                 condition Keycloak's own base theme uses, just relocated. -->
            <#if social?? && social.providers?has_content>
                <#list social.providers as p>
                    <a id="social-${p.alias}" class="netka-idp-btn" type="button" href="${p.loginUrl}">
                        <#if p.iconClasses?has_content>
                            <i class="${properties.kcCommonLogoIdP!} ${p.iconClasses!}" aria-hidden="true"></i>
                        </#if>
                        <span>${p.displayName!}</span>
                    </a>
                </#list>
            </#if>

            <#-- Static placeholder — SAML SSO has no Identity Provider
                 configured yet, this is honestly disabled rather than
                 pretending to work. Once a real SAML IdP is added in
                 Keycloak (Identity Providers -> Add provider -> SAML v2.0),
                 replace this with a second <#list> entry the same shape as
                 the Microsoft one above, or give it its own iconClasses so
                 it renders through the loop naturally instead. -->
            <button type="button" class="netka-idp-btn netka-idp-btn--pending" disabled aria-disabled="true">
                <span>SAML SSO (รอการตั้งค่า)</span>
            </button>
        </div>

        <div id="netka-login-divider"><span>หรือใช้อีเมล</span></div>

        <#-- Decorative only — self-registration is off for this realm
             (registrationAllowed=false, accounts are provisioned by
             HR/admin), so "สมัครสมาชิก" doesn't switch to a real Keycloak
             registration form. It shows a short contact note instead of
             either silently doing nothing or implying a signup flow that
             isn't actually enabled. -->
        <div id="netka-login-tabs" role="tablist">
            <button type="button" class="netka-tab netka-tab--active" role="tab" aria-selected="true" data-netka-tab="signin">เข้าสู่ระบบ</button>
            <button type="button" class="netka-tab" role="tab" aria-selected="false" data-netka-tab="signup">สมัครสมาชิก</button>
        </div>

        <div data-netka-panel="signin">
            <div id="kc-form">
              <div id="kc-form-wrapper">
                <#if realm.password>
                    <form id="kc-form-login" onsubmit="login.disabled = true; return true;" action="${url.loginAction}" method="post">
                        <#if !usernameHidden??>
                            <div class="${properties.kcFormGroupClass!}">
                                <label for="username" class="${properties.kcLabelClass!}"><#if !realm.loginWithEmailAllowed>${msg("username")}<#elseif !realm.registrationEmailAsUsername>${msg("usernameOrEmail")}<#else>${msg("email")}</#if></label>

                                <input tabindex="2" id="username" class="${properties.kcInputClass!}" name="username" value="${(login.username!'')}"  type="text" autofocus autocomplete="username"
                                       aria-invalid="<#if messagesPerField.existsError('username','password')>true</#if>"
                                />

                                <#if messagesPerField.existsError('username','password')>
                                    <span id="input-error" class="${properties.kcInputErrorMessageClass!}" aria-live="polite">
                                            ${kcSanitize(messagesPerField.getFirstError('username','password'))?no_esc}
                                    </span>
                                </#if>

                            </div>
                        </#if>

                        <div class="${properties.kcFormGroupClass!}">
                            <label for="password" class="${properties.kcLabelClass!}">${msg("password")}</label>

                            <div class="${properties.kcInputGroup!}">
                                <input tabindex="3" id="password" class="${properties.kcInputClass!}" name="password" type="password" autocomplete="current-password"
                                       aria-invalid="<#if messagesPerField.existsError('username','password')>true</#if>"
                                />
                                <button class="${properties.kcFormPasswordVisibilityButtonClass!}" type="button" aria-label="${msg("showPassword")}"
                                        aria-controls="password" data-password-toggle tabindex="4"
                                        data-icon-show="${properties.kcFormPasswordVisibilityIconShow!}" data-icon-hide="${properties.kcFormPasswordVisibilityIconHide!}"
                                        data-label-show="${msg('showPassword')}" data-label-hide="${msg('hidePassword')}">
                                    <i class="${properties.kcFormPasswordVisibilityIconShow!}" aria-hidden="true"></i>
                                </button>
                            </div>

                            <#if usernameHidden?? && messagesPerField.existsError('username','password')>
                                <span id="input-error" class="${properties.kcInputErrorMessageClass!}" aria-live="polite">
                                        ${kcSanitize(messagesPerField.getFirstError('username','password'))?no_esc}
                                </span>
                            </#if>

                        </div>

                        <div class="${properties.kcFormGroupClass!} ${properties.kcFormSettingClass!}">
                            <div id="kc-form-options">
                                <#if realm.rememberMe && !usernameHidden??>
                                    <div class="checkbox">
                                        <label>
                                            <#if login.rememberMe??>
                                                <input tabindex="5" id="rememberMe" name="rememberMe" type="checkbox" checked> ${msg("rememberMe")}
                                            <#else>
                                                <input tabindex="5" id="rememberMe" name="rememberMe" type="checkbox"> ${msg("rememberMe")}
                                            </#if>
                                        </label>
                                    </div>
                                </#if>
                                </div>
                                <div class="${properties.kcFormOptionsWrapperClass!}">
                                    <#if realm.resetPasswordAllowed>
                                        <span><a tabindex="6" href="${url.loginResetCredentialsUrl}">${msg("doForgotPassword")}</a></span>
                                    </#if>
                                </div>

                          </div>

                          <div id="kc-form-buttons" class="${properties.kcFormGroupClass!}">
                              <input type="hidden" id="id-hidden-input" name="credentialId" <#if auth.selectedCredential?has_content>value="${auth.selectedCredential}"</#if>/>
                              <input tabindex="7" class="${properties.kcButtonClass!} ${properties.kcButtonPrimaryClass!} ${properties.kcButtonBlockClass!} ${properties.kcButtonLargeClass!}" name="login" id="kc-login" type="submit" value="${msg("doLogIn")}"/>
                          </div>
                    </form>
                </#if>
                </div>
            </div>
        </div>

        <div data-netka-panel="signup" hidden>
            <p id="netka-signup-note">บัญชีผู้ใช้ Netka Academy ถูกสร้างโดยฝ่ายบุคคล/ผู้ดูแลระบบเท่านั้น กรุณาติดต่อทีมงานเพื่อขอสร้างบัญชีใหม่</p>
        </div>

        <script type="module" src="${url.resourcesPath}/js/passwordVisibility.js"></script>
        <script type="module" src="${url.resourcesPath}/js/netka-tabs.js"></script>
    <#elseif section = "info" >
        <#-- Intentionally empty — registrationAllowed is false on this realm
             (see the signup tab note above), and the original section=info
             registration link only ever rendered when it's true anyway, so
             this was already a no-op inherited from the base theme. -->
    <#elseif section = "socialProviders" >
        <#-- Intentionally empty — rendered inside section=form above instead,
             see this file's header comment for why. -->
    </#if>

</@layout.registrationLayout>
