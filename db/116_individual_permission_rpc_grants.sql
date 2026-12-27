-- Individual permission RPCs require an authenticated user, not a server key.
-- Normalize explicit grants left by different public schema defaults.
revoke execute on function
  public.my_individual_permissions(),
  public.individual_permission_overview(),
  public.manage_individual_permission(text, uuid, text, public.member_role, uuid, text, date)
from public, anon, service_role;
