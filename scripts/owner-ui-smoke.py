from playwright.sync_api import sync_playwright,expect
import os
with sync_playwright() as p:
    opts={'headless':True,'args':['--no-sandbox']}
    if os.environ.get('CHROMIUM_PATH'):opts['executable_path']=os.environ['CHROMIUM_PATH']
    browser=p.chromium.launch(**opts)
    context=browser.new_context(viewport={'width':1440,'height':900})
    page=context.new_page();page.goto('http://localhost:8789/owner-access')
    def login():
        page.locator('dialog input[name=email]').fill('owner@qa.invalid')
        page.locator('dialog input[name=password]').fill('qatestpassword123')
        page.locator('dialog button[type=submit]').click()
    login();expect(page.locator('.page-title')).to_have_text('Uthibitisho wa mmiliki')
    expect(page.locator('.programme-admin')).to_contain_text('owner@qa.invalid')
    page.locator('[data-act=owner-claim]').click()
    ref=page.locator('.claim-reference');ref.wait_for();reference=ref.inner_text()
    assert len(reference)==36
    assert page.request.get('http://localhost:8789/api/admin/users').status==403
    grant=page.request.post('http://localhost:8789/__qa__/authorize-owner',data={'reference':reference});assert grant.ok
    assert page.request.get('http://localhost:8789/api/admin/users').status==401
    page.goto('http://localhost:8789/admin');login()
    expect(page.locator('.admin-content .metrics')).to_be_visible()
    page.locator('[data-section=users]').click()
    page.locator('#admin-user-query').fill('qa_delete');page.locator('form[data-form=admin-user-search] button[type=submit]').click()
    expect(page.locator('table tbody tr')).to_have_count(1)
    row=page.locator('table tbody tr').first;expect(row).to_contain_text('@qa_delete')
    page.screenshot(path='.tmp/v110-owner-users.png')
    row.locator('[data-action=banned]').click()
    page.locator('dialog textarea[name=reason]').fill('Isolated QA ban')
    page.locator('dialog form button.primary').click()
    expect(page.locator('[data-action=delete]')).to_be_visible()
    page.locator('[data-action=delete]').click()
    page.locator('dialog input[name=confirmUsername]').fill('qa_delete')
    page.locator('dialog textarea[name=reason]').fill('Isolated QA deletion')
    page.locator('dialog input[name=password]').fill('qatestpassword123')
    page.locator('dialog form button.danger').click()
    expect(page.locator('table tbody tr')).to_have_count(0)
    assert page.request.get('http://localhost:8789/api/admin/users?q=qa_delete').json()['items']==[]
    page.locator('[data-section=audit]').click()
    expect(page.locator('table')).to_contain_text('owner_bootstrap')
    expect(page.locator('table')).to_contain_text('delete')
    print('Local owner private login, one-time reference, fixture-only operator grant, forced re-login, searchable users, ban + guarded deletion and audit passed')
    browser.close()
