import React from 'react';
import { useNavigate } from 'react-router-dom';
import AdminShell, { AdminLogin as Gate } from '../components/admin/AdminShell';

/** /admin 입구: 다른 관리자 화면의 비밀번호 확인 카드와 같은 모양. 확인되면 성과 화면으로 */
const AdminLogin: React.FC = () => {
    const navigate = useNavigate();

    const check = async (pw: string) => {
        let res: Response;
        try {
            res = await fetch('/api/auth/verify', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ password: pw }),
            });
        } catch {
            throw new Error('네트워크 오류입니다. 잠시 후 다시 시도해 주세요.');
        }
        if (!res.ok) throw new Error('비밀번호가 맞지 않습니다.');
        sessionStorage.setItem('publishKey', pw);
        localStorage.setItem('isAdmin', 'true');
        navigate('/admin/stats');
    };

    return (
        <AdminShell>
            <Gate title="관리자" check={check} />
        </AdminShell>
    );
};

export default AdminLogin;
