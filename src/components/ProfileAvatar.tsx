import React from 'react';
import { Shield, Store, UserCheck, Warehouse } from 'lucide-react';
import { UserRole } from '../types/warehouse';

interface ProfileAvatarProps {
  src?: string | null;
  name?: string;
  email?: string;
  role?: UserRole;
  sizeClass?: string;
  textClass?: string;
  iconMode?: boolean;
  className?: string;
  alt?: string;
}

/**
 * Circular profile avatar that automatically fits any photo with object-cover
 * and falls back cleanly to initials or a role icon when no photo is set.
 */
export const ProfileAvatar: React.FC<ProfileAvatarProps> = ({
  src,
  name,
  email,
  role,
  sizeClass = 'w-10 h-10',
  textClass = 'text-xs font-bold',
  iconMode = false,
  className = '',
  alt,
}) => {
  const initial = ((name || '').trim() || (email || 'U').trim()).charAt(0).toUpperCase() || 'U';
  const label = alt || name || email || 'Profile photo';

  if (src) {
    return (
      <img
        src={src}
        alt={label}
        className={`${sizeClass} aspect-square rounded-full object-cover object-center shrink-0 bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] ${className}`}
      />
    );
  }

  return (
    <div
      aria-label={label}
      className={`${sizeClass} aspect-square rounded-full bg-[#dffaf3] dark:bg-[#162c22]/80 text-[#0e7562] dark:text-[#c8ff4d] border border-[#a4efe0]/70 dark:border-[#263c32] flex items-center justify-center shrink-0 ${textClass} ${className}`}
    >
      {iconMode ? (
        role === 'shop_staff' ? (
          <Store className="w-1/2 h-1/2" />
        ) : role === 'warehouse_staff' ? (
          <Warehouse className="w-1/2 h-1/2" />
        ) : role === 'salesman' ? (
          <UserCheck className="w-1/2 h-1/2" />
        ) : (
          <Shield className="w-1/2 h-1/2" />
        )
      ) : (
        <span>{initial}</span>
      )}
    </div>
  );
};
